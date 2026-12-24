# Pikselowe biuro

Nieoficjalna aplikacja na Windows: pikselowe biuro, w którym rozmawiasz z agentami Claude Code. Uruchamia Claude Code zainstalowany na Twoim komputerze. Projekt nie jest związany z firmą Anthropic. [English summary](#english)

![Biuro z przykładowymi danymi](docs/screenshot.png)

Repozytorium zawiera tylko kod źródłowy. Aplikację budujesz u siebie, na własny użytek.

## Wymagania

- Windows 10 lub 11 (sprawdzone na Windows 11)
- [Claude Code](https://code.claude.com/docs/en/setup) z ustawionym [uwierzytelnianiem](https://code.claude.com/docs/en/authentication)
- [Node.js](https://nodejs.org) 26 z npm 11 i [Git](https://git-scm.com)

## Instalacja od zera

1. Zainstaluj Node.js, Git i Claude Code.
2. Ustaw uwierzytelnianie Claude Code poza aplikacją. Zalecany jest własny klucz API w zmiennej środowiskowej `ANTHROPIC_API_KEY`. Po jej ustawieniu otwórz nowy terminal.
3. Pobierz i zbuduj:

```powershell
git clone https://github.com/Tmalini7/pikselowe-biuro
cd pikselowe-biuro
npm ci
npm run dist
```

4. Uruchom `release\PikseloweBiuro-0.1.1-portable.exe`. Plik nie jest podpisany, więc Windows może pokazać ostrzeżenie SmartScreen. Zamiast budować paczkę możesz użyć `npm start`.

## Pierwsze uruchomienie

1. Wybierz folder, w którym będą pracować agenci. Projekty powstaną w jego podfolderze `projects`.
2. Jeśli nie ma w nim `.claude/agents`, możesz utworzyć zestaw startowy 13 agentów. Istniejące pliki nie są nadpisywane. Aplikacja działa też z Twoimi agentami, pod dowolnymi nazwami.
3. Przed pierwszą wiadomością potwierdzasz użycie swojej konfiguracji Claude Code. Gdy aplikacja wykryje płatną konfigurację (klucz API lub token, `apiKeyHelper`, Bedrock, Vertex, Foundry), pokaże to osobno. Bez potwierdzenia nic nie jest wysyłane.

Folder zmienisz, a potwierdzenie cofniesz w „Ustawieniach”.

## Bezpieczeństwo i zgody

- **Wybieraj tylko foldery, którym ufasz.** Claude Code używa zapisanych w nich ustawień, reguł `allow`, hooków i agentów. Hooki uruchamiają polecenia na Twoim komputerze.
- Prośby o zgodę, których wymaga Claude Code, trafiają do okna. To, o co Claude Code pyta, zależy od Twoich ustawień i ustawień folderu. Przy długim poleceniu „Zezwól” działa dopiero po przewinięciu do końca.
- Brak odpowiedzi przez 10 minut, zamknięcie okna albo zatrzymanie rozmowy oznacza odmowę.
- Aplikacja sama niczego nie ogranicza ani nie liczy kosztów. Limity wydatków ustaw u dostawcy.
- Jeśli folder ma hook `.claude/hooks/money-guard.mjs` ustawiony w `.claude/settings.json`, aplikacja uruchamia go dodatkowo, żeby pokazać jego ostrzeżenie w prośbie o zgodę.
- Linki `http(s)` z odpowiedzi otwierają się w przeglądarce; inne są blokowane.

## Zasady użycia

Pikselowe biuro to nieoficjalny, darmowy projekt. Nie stworzyła go, nie wspiera ani nie zatwierdziła firma Anthropic. „Claude” i „Claude Code” to nazwy należące do Anthropic i służą tu tylko do opisania, co uruchamia aplikacja.

**Czego potrzebujesz.** Aplikacja uruchamia Claude Code, który instalujesz sam z oficjalnego źródła. Nie zawiera go i nie zmienia.

**Uwierzytelnianie.** Zalecany sposób to własny klucz API z Claude Console w zmiennej środowiskowej `ANTHROPIC_API_KEY` albo obsługiwany dostawca chmury. Koszty rozlicza z Tobą bezpośrednio Anthropic lub ten dostawca. Aplikacja nie oferuje logowania do Claude, nie zapisuje poświadczeń i nie pośredniczy w płatnościach. Nie zmienia też metod uwierzytelniania wbudowanych w Claude Code. Sprawdź, co obejmuje Twoja umowa z Anthropic: [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance).

**To jest AI.** Postacie w biurze to agenci AI, a nie ludzie. Mogą się mylić, zmieniać pliki i uruchamiać polecenia. Czytaj prośby o zgodę, sprawdzaj wyniki i rób kopie zapasowe.

**Prywatność.** Autor nie zbiera Twoich danych, a aplikacja nie ma własnego serwera ani analityki. Imiona agentów i przypisania rozmów zapisuje w `%APPDATA%\pikselowe-biuro`. Czyta też historię rozmów, którą Claude Code trzyma na Twoim komputerze. Claude Code wysyła polecenia i odpowiedzi do Anthropic lub wybranego dostawcy: [Data usage](https://code.claude.com/docs/en/data-usage). Nie wklejaj kluczy ani prywatnych rozmów do zgłoszeń na GitHubie.

**Licencja.** Kod tego repozytorium jest na licencji MIT, bez gwarancji. Licencja nie obejmuje Claude Code ani pakietu `@anthropic-ai/claude-agent-sdk`, które mają własne warunki Anthropic. Udostępniamy tylko kod źródłowy, bez gotowego pliku `.exe`.

Szczegóły o bibliotekach: [THIRD_PARTY.md](THIRD_PARTY.md).

## Dane lokalne

| Gdzie | Co |
| - | - |
| `%APPDATA%\pikselowe-biuro\config.json` | wybrany folder i Twoje potwierdzenie (nazwy wykrytych ustawień, nigdy ich wartości) |
| `%APPDATA%\pikselowe-biuro\office.json` | imiona agentów i przypisanie rozmów do projektów |
| reszta `%APPDATA%\pikselowe-biuro` | pliki pomocnicze Electrona |
| `%USERPROFILE%\.claude\projects` | historia rozmów zapisywana przez Claude Code |

Uszkodzony `config.json` lub `office.json` jest odkładany obok jako `…uszkodzony-…`.

## Zmienne (opcjonalne)

- `OFFICE_REPO`: folder z agentami (wygrywa z wyborem w aplikacji).
- `OFFICE_CLAUDE_PATH`: pełna ścieżka do `claude.exe`, jeśli nie ma go w `PATH`.

## Ograniczenia

- Tylko Windows. Interfejs po polsku.
- Rozmowy sprzed aplikacji są w projekcie „Ogólne” i nie da się ich przenieść.
- Po zmianie folderu widać tylko rozmowy z nowego folderu.
- Rozmowa kończy turę dopiero, gdy skończą się jej zadania w tle. Jeśli agent zostawi w tle np. serwer, użyj „zatrzymaj”.
- Rozmowa używana przez inny program (albo zmieniana w ostatnich 90 sekundach) jest tylko do odczytu.
- Wykrywanie płatnej konfiguracji i odczyt historii opierają się na zachowaniu Claude Code i mogą przestać działać po aktualizacji. Sprawdzaj rozliczenia u dostawcy.

## Rozwój

| Polecenie | Co robi |
| - | - |
| `npm run dev` | cała aplikacja z przeładowaniem interfejsu |
| `npm run dev:web` | sam interfejs w przeglądarce, bez silnika |
| `npm test` | testy |
| `npm run typecheck` | typy silnika i interfejsu |
| `npm run lint` | lint |
| `npm run dist` | paczka przenośna w `release/` |

## English

Pikselowe biuro ("pixel office") is an unofficial Windows app for talking to Claude Code agents shown as pixel-art characters. It runs the Claude Code installed on your computer. The interface is in Polish. Source code only.

**Requirements:** Windows 10 or 11, [Claude Code](https://code.claude.com/docs/en/setup) with [authentication](https://code.claude.com/docs/en/authentication) set up, Node.js 26, Git.

**Install:** `git clone https://github.com/Tmalini7/pikselowe-biuro`, then `npm ci` and `npm run dist` in that folder, then run the `.exe` from `release/`. On first start pick a folder you trust (its hooks and settings are used), optionally create the starter agents, and confirm the use of your configuration before the first message.

## Terms of use

Pikselowe biuro is a free, unofficial project. It is not made, endorsed or supported by Anthropic. "Claude" and "Claude Code" are names owned by Anthropic and are used here only to describe what the app runs.

**What you need.** The app runs Claude Code, which you install yourself from the official source. The app does not include or modify it.

**Authentication.** The recommended method is your own API key from Claude Console in the `ANTHROPIC_API_KEY` environment variable, or a supported cloud provider. Anthropic or that provider bills you directly. The app does not offer Claude login, store credentials or handle payments. It also does not change the authentication methods built into Claude Code. Check what your agreement with Anthropic covers: [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance).

**This is AI.** The characters in the office are AI agents, not people. They can make mistakes, change files and run commands. Read permission requests, check the results and keep backups.

**Privacy.** The author does not collect your data, and the app has no server or analytics of its own. It saves agent names and chat assignments in `%APPDATA%\pikselowe-biuro`. It also reads the chat history that Claude Code keeps on your computer. Claude Code sends prompts and responses to Anthropic or your chosen provider: [Data usage](https://code.claude.com/docs/en/data-usage). Do not paste keys or private chats into GitHub issues.

**License.** The code in this repository is available under the MIT License, without warranty. The license does not cover Claude Code or the `@anthropic-ai/claude-agent-sdk` package, which have their own Anthropic terms. Only source code is provided, with no prebuilt `.exe`.
