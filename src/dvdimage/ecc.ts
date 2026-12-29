// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// An ECC block of a DVD: sixteen sectors with their parity, and where each byte of it lies on the track. This file
// is a TypeScript port of DvdEccBlockEncoder.cs of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12.
//
// How it works: the sixteen scrambled data frames are stacked into 192 rows of 172 bytes. Every column gets 16
// parity bytes below it (PO), every row 10 at its end (PI): 208 rows of 182 bytes. The 16 parity rows are then
// dealt out, one behind every 12 data rows, so each sector becomes 13 rows; a row is written as two sync frames
// of 91 bytes. From this follows the one thing the picture engine needs: at which channel bit of the block a
// given byte of the image is written (`payloadChannelOffset`).

import { BITS_PER_SYNC_FRAME, BYTES_PER_SYNC_FRAME, boundary, EfmPlusEncoder, EfmPlusWordScorer, type Boundary } from './efm.ts';
import { appendPi, appendPo, buildScrambledFrame, type ReplayMedia } from './frame.ts';

/** Sectors of an ECC block. */
export const SECTOR_COUNT = 16;
/** Bytes of a sector in the image file. */
export const PAYLOAD_BYTES_PER_SECTOR = 2048;
/** Bytes of an ECC block in the image file. */
export const PAYLOAD_BYTES_PER_BLOCK = SECTOR_COUNT * PAYLOAD_BYTES_PER_SECTOR;
/** Channel bits a sector takes on the track: 26 sync frames of 1488. */
export const CHANNEL_BITS_PER_SECTOR = 38_688;
/** Channel bits of an ECC block. */
export const CHANNEL_BITS_PER_BLOCK = SECTOR_COUNT * CHANNEL_BITS_PER_SECTOR;
/** Sync frames of a sector and of a block. */
export const SYNC_FRAMES_PER_SECTOR = 26, SYNC_FRAME_COUNT = SECTOR_COUNT * SYNC_FRAMES_PER_SECTOR;

const ECC_ROWS = 208, DATA_ROWS = 192, DATA_COLUMNS = 172, ECC_COLUMNS = 182;
/** Bytes of a block with all its parity. */
export const RECORDING_BYTES = ECC_ROWS * ECC_COLUMNS;
// Which sync code begins the first and the second sync frame of each of the 13 rows of a sector.
const FIRST_SYNC = [0, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4], SECOND_SYNC = [5, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7];

/** The sync category (0 to 7) of a sync frame of the block. */
export function syncCategory(syncFrameIndex: number): number {
  if (!(syncFrameIndex >= 0 && syncFrameIndex < SYNC_FRAME_COUNT)) throw new RangeError('Sync frame index out of range.');
  const within = syncFrameIndex % SYNC_FRAMES_PER_SECTOR, row = within >> 1;
  return (within & 1) === 0 ? FIRST_SYNC[row] : SECOND_SYNC[row];
}
/** Where byte (`eccRow`, `eccColumn`) of the block with parity lies once the parity rows are dealt out. */
export function recordingFrameIndex(eccRow: number, eccColumn: number): number {
  if (!(eccRow >= 0 && eccRow < ECC_ROWS) || !(eccColumn >= 0 && eccColumn < ECC_COLUMNS)) throw new RangeError('ECC position out of range.');
  const recordingRow = eccRow < DATA_ROWS ? eccRow + Math.floor(eccRow / 12) : 13 * (eccRow - 191) - 1;
  return recordingRow * ECC_COLUMNS + eccColumn;
}
/** Where a byte of the image (0 to 32767 within its block) lies among the recording frames. */
export function payloadRecordingFrameIndex(payloadIndex: number): number {
  if (!(payloadIndex >= 0 && payloadIndex < PAYLOAD_BYTES_PER_BLOCK)) throw new RangeError('Payload index out of range.');
  const sector = Math.floor(payloadIndex / PAYLOAD_BYTES_PER_SECTOR), frameIndex = 12 + (payloadIndex % PAYLOAD_BYTES_PER_SECTOR);
  return recordingFrameIndex(sector * 12 + Math.floor(frameIndex / DATA_COLUMNS), frameIndex % DATA_COLUMNS);
}
/** The channel bit of the block at which the 16-bit word of a byte of the image begins. */
export function payloadChannelOffset(payloadIndex: number): number {
  const recordingIndex = payloadRecordingFrameIndex(payloadIndex);
  const syncFrame = Math.floor(recordingIndex / BYTES_PER_SYNC_FRAME), byteInFrame = recordingIndex % BYTES_PER_SYNC_FRAME;
  return syncFrame * BITS_PER_SYNC_FRAME + 32 + byteInFrame * 16;
}

/** The sixteen data frames with PO and PI parity, 208 rows of 182 bytes, parity rows still at the end. */
export function buildEccBytes(payloads: Uint8Array, firstPsn: number, media: ReplayMedia = 'dvd-r'): Uint8Array<ArrayBuffer> {
  const ecc = new Uint8Array(RECORDING_BYTES);
  for (let sector = 0; sector < SECTOR_COUNT; sector++) {
    const frame = buildScrambledFrame(payloads.subarray(sector * PAYLOAD_BYTES_PER_SECTOR, (sector + 1) * PAYLOAD_BYTES_PER_SECTOR), firstPsn + sector, media);
    for (let row = 0; row < 12; row++) ecc.set(frame.subarray(row * DATA_COLUMNS, (row + 1) * DATA_COLUMNS), (sector * 12 + row) * ECC_COLUMNS);
  }
  const column = new Uint8Array(DATA_ROWS), parity = new Uint8Array(16);
  for (let c = 0; c < DATA_COLUMNS; c++) {
    for (let row = 0; row < DATA_ROWS; row++) column[row] = ecc[row * ECC_COLUMNS + c];
    appendPo(column, parity);
    for (let row = 0; row < 16; row++) ecc[(DATA_ROWS + row) * ECC_COLUMNS + c] = parity[row];
  }
  for (let row = 0; row < ECC_ROWS; row++) appendPi(ecc.subarray(row * ECC_COLUMNS, row * ECC_COLUMNS + DATA_COLUMNS), ecc.subarray(row * ECC_COLUMNS + DATA_COLUMNS, (row + 1) * ECC_COLUMNS));
  return ecc;
}
/** Deals the 16 parity rows out, one behind every 12 data rows: the order in which the rows are written. */
export function interleaveRecordingFrames(ecc: Uint8Array): Uint8Array<ArrayBuffer> {
  if (ecc.length !== RECORDING_BYTES) throw new RangeError('Unexpected ECC Block size.');
  const frames = new Uint8Array(ecc.length);
  for (let row = 0; row < ECC_ROWS; row++) {
    const destination = row < DATA_ROWS ? row + Math.floor(row / 12) : 13 * (row - 191) - 1;
    frames.set(ecc.subarray(row * ECC_COLUMNS, (row + 1) * ECC_COLUMNS), destination * ECC_COLUMNS);
  }
  return frames;
}
/** The block as it is written: 208 rows of 182 bytes in track order. `payloads` are the 32768 bytes of the image. */
export const buildRecordingFrames = (payloads: Uint8Array, firstPsn: number, media: ReplayMedia = 'dvd-r') =>
  interleaveRecordingFrames(buildEccBytes(payloads, firstPsn, media));

/**
 * The recording frames after some bytes of the image have changed, worked out from the old frames: only the
 * sectors, parity columns and rows that are touched are redone. Gives the same as building anew.
 */
export function updateRecordingFrames(current: Uint8Array, updated: Uint8Array, currentFrames: Uint8Array, firstPsn: number, media: ReplayMedia = 'dvd-r'): Uint8Array<ArrayBuffer> {
  if (current.length !== PAYLOAD_BYTES_PER_BLOCK || updated.length !== PAYLOAD_BYTES_PER_BLOCK) throw new RangeError(`An ECC Block needs exactly ${PAYLOAD_BYTES_PER_BLOCK} payload bytes.`);
  if (currentFrames.length !== RECORDING_BYTES) throw new RangeError('Unexpected recording-frame byte count.');
  const frames = new Uint8Array(currentFrames), changedColumns = new Uint8Array(DATA_COLUMNS), changedRows = new Uint8Array(ECC_ROWS);
  for (let sector = 0; sector < SECTOR_COUNT; sector++) {
    const from = sector * PAYLOAD_BYTES_PER_SECTOR, to = from + PAYLOAD_BYTES_PER_SECTOR;
    let same = true; for (let i = from; i < to && same; i++) same = current[i] === updated[i];
    if (same) continue;
    const dataFrame = buildScrambledFrame(updated.subarray(from, to), firstPsn + sector, media);
    for (let row = 0; row < 12; row++) {
      const eccRow = sector * 12 + row, at = recordingFrameIndex(eccRow, 0);
      let rowChanged = false;
      for (let c = 0; c < DATA_COLUMNS; c++) if (dataFrame[row * DATA_COLUMNS + c] !== frames[at + c]) { changedColumns[c] = 1; rowChanged = true; }
      if (rowChanged) { frames.set(dataFrame.subarray(row * DATA_COLUMNS, (row + 1) * DATA_COLUMNS), at); changedRows[eccRow] = 1; }
    }
  }
  const column = new Uint8Array(DATA_ROWS), parity = new Uint8Array(16);
  for (let c = 0; c < DATA_COLUMNS; c++) {
    if (!changedColumns[c]) continue;
    for (let row = 0; row < DATA_ROWS; row++) column[row] = frames[recordingFrameIndex(row, c)];
    appendPo(column, parity);
    for (let p = 0; p < 16; p++) {
      const eccRow = DATA_ROWS + p, at = recordingFrameIndex(eccRow, c);
      if (frames[at] !== parity[p]) { frames[at] = parity[p]; changedRows[eccRow] = 1; }
    }
  }
  for (let row = 0; row < ECC_ROWS; row++) {
    if (!changedRows[row]) continue;
    const at = recordingFrameIndex(row, 0);
    appendPi(frames.subarray(at, at + DATA_COLUMNS), frames.subarray(at + DATA_COLUMNS, at + ECC_COLUMNS));
  }
  return frames;
}

/** An ECC block as channel levels (1 land, 0 pit), with the modulator's state behind it. */
export interface EncodedEccBlock { channelLevels: Uint8Array<ArrayBuffer>; finalBoundary: Boundary; firstPsn: number }

/** Recording frames to channel levels: every row as two sync frames. */
export function encodeRecordingFrames(recordingFrames: Uint8Array, firstPsn: number, initial: Boundary): EncodedEccBlock {
  if (recordingFrames.length !== RECORDING_BYTES) throw new RangeError('Unexpected recording-frame byte count.');
  const channelLevels = new Uint8Array(CHANNEL_BITS_PER_BLOCK), modulator = new EfmPlusEncoder();
  let at = boundary(initial.state, initial.dsv, initial.isLand);
  for (let frame = 0; frame < SYNC_FRAME_COUNT; frame++) {
    at = modulator.encodeSyncFrame(recordingFrames.subarray(frame * BYTES_PER_SYNC_FRAME, (frame + 1) * BYTES_PER_SYNC_FRAME), syncCategory(frame), at,
      channelLevels.subarray(frame * BITS_PER_SYNC_FRAME, (frame + 1) * BITS_PER_SYNC_FRAME));
  }
  return { channelLevels, finalBoundary: at, firstPsn };
}
/**
 * One ECC block of the data zone as it lies on the disc: the 32768 bytes of the image at sector `initialLba`
 * become 618 992 channel levels. `psnOffset` is the sector number of sector 0 of the image, 0x30000 on a DVD.
 */
export function encodeEccBlock(payloads: Uint8Array, initialLba: number, psnOffset: number, initial: Boundary, media: ReplayMedia = 'dvd-r'): EncodedEccBlock {
  if (payloads.length !== PAYLOAD_BYTES_PER_BLOCK) throw new RangeError(`An ECC Block needs exactly ${PAYLOAD_BYTES_PER_BLOCK} payload bytes.`);
  const firstPsn = initialLba + psnOffset;
  if ((firstPsn & 0xf) !== 0) throw new RangeError(`The first PSN 0x${firstPsn.toString(16)} is not aligned to a 16-sector ECC Block.`);
  if (firstPsn > 0x00fffff0) throw new RangeError('The ECC Block exceeds the 24-bit PSN range.');
  return encodeRecordingFrames(buildRecordingFrames(payloads, firstPsn, media), firstPsn, initial);
}
/** Where the modulator stands behind a block, found word by word without writing the channel levels. */
export function replayRecordingFrameBoundary(recordingFrames: Uint8Array, initial: Boundary): Boundary {
  if (recordingFrames.length !== RECORDING_BYTES) throw new RangeError('Unexpected recording-frame byte count.');
  const unconstrained = new Int8Array(BYTES_PER_SYNC_FRAME).fill(-1), scorer = new EfmPlusWordScorer();
  let at = boundary(initial.state, initial.dsv, initial.isLand);
  for (let frame = 0; frame < SYNC_FRAME_COUNT; frame++) {
    at = scorer.scoreSyncFrame(recordingFrames.subarray(frame * BYTES_PER_SYNC_FRAME, (frame + 1) * BYTES_PER_SYNC_FRAME), syncCategory(frame), at, unconstrained).boundary;
  }
  return at;
}
