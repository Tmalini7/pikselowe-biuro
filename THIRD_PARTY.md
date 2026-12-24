# Elementy innych autorów

Licencja MIT z pliku `LICENSE` dotyczy tylko kodu i grafik tego repozytorium. Repozytorium nie zawiera bibliotek: pobiera je `npm ci`. Poniżej to, co trafia do pliku `.exe`, który budujesz u siebie.

| Element | Wersja | Licencja | Uwagi |
| - | - | - | - |
| `@anthropic-ai/claude-agent-sdk` | 0.3.358 | własnościowa: „© Anthropic PBC. All rights reserved. Use is subject to the Legal Agreements”, [warunki](https://code.claude.com/docs/en/legal-and-compliance) | jej kod JavaScript jest wbudowany w `dist/main/index.js`, więc **trafia do `.exe`**; może zawierać kod innych autorów |
| Electron | 45.8.2 | MIT | paczka zawiera `LICENSE.electron.txt` |
| Chromium, Node.js i ich składniki (w tym FFmpeg) | z Electronem | różne, m.in. BSD, MIT, LGPL | paczka zawiera `LICENSES.chromium.html` |
| NSIS i 7-Zip (samorozpakowujący się plik przenośny) | z electron-builder | zlib/libpng; LGPL | dodaje je `npm run dist` |
| Mały fragment kodu pomocniczego Vite | 8 | MIT | w kodzie interfejsu |

Program Claude Code (`claude.exe`) nie jest częścią paczki.

**Nie udostępniaj zbudowanego `.exe` innym osobom.** Zawiera kod SDK, a nie mamy wyraźnego prawa do jego rozpowszechniania.

Czcionka pikselowa, postacie, sceny i ikona są narysowane kodem z tego repozytorium. Napisy w interfejsie korzystają z czcionek systemu Windows, których paczka nie zawiera.
