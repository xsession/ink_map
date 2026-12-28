# InkMap on other devices

InkMap runs on your computer. Tablets, phones and other computers in the same network open it in their browser. This is off until you
turn it on in Settings → Other devices, or start InkMap with `--lan`.

| Address | For |
| --- | --- |
| `http://localhost:4747` | this computer only |
| `https://192.168.1.20:4748` | paired devices; always the next port |
| `http://192.168.1.20:4748` | the setup page with the certificate, nothing else |

Your computer has its own address in place of `192.168.1.20`; Settings shows it. If devices cannot connect, allow port 4748 in the firewall of the
computer for your home network.

## The certificate

Browsers trust a website because a known company vouches for it. Nobody does that for a computer at home, so InkMap makes a certificate of
its own, which each device has to accept once.

- **Compare the fingerprint.** The setup page itself is not encrypted, so somebody in your network could in theory swap the certificate. The
  SHA-256 fingerprint shown by the device must be the one in InkMap's Settings. You can also save the certificate there and carry it over.
- **It cannot be misused for websites.** It is limited to private network addresses and names ending in `.local`, and the key that made it
  was thrown away. Keep the folder `lan` in InkMap's data folder private all the same.
- **Without it** pairing works too, but the browser warns, InkMap cannot be installed as an app, and quick notes need the computer.
- **To stop trusting it,** remove “InkMap on …” from the certificates of the device.
- Firefox on Android does not use certificates you installed, unless you allow that in its settings.

## Pairing

A code works once and for ten minutes. A paired device may read and change all notes, like you at the computer. Only the computer itself
can pair and remove devices, choose the backup folder and set up the assistant. Remove a lost device in Settings; it is out at once.
Devices are paired with one vault. An encrypted vault still asks for its password.

## Quick notes

- Notes arrive in the notebook `Inbox`, named after the time and their first words.
- While they wait on the device they are **not encrypted**, even if the vault is.
- On Android, *Share → InkMap* in other apps may appear after installing. It depends on the browser; iPhone and iPad do not offer it.
- An installed app on iPhone or iPad may ask to be paired again, as it can have a memory separate from Safari.
- The app belongs to the address you opened it with. If your computer gets a new address, choose its `.local` name in Settings instead and
  pair with that, or give the computer a fixed address in your router.
