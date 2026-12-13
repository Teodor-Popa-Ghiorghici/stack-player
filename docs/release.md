# Installing and releasing The Stack

## Install (Windows)
1. Download `The-Stack-<version>-win-x64.exe` from the release page (or the `installers-windows` artifact of a CI run).
2. Double-click it. The build is **unsigned**, so Windows shows "Windows protected your PC": press **More info**, then
   **Run anyway**. It installs for you only, no administrator needed; you can pick the folder.
3. Start **The Stack** from the Start menu or the desktop icon. First start asks where your music is.
4. No installer wanted: `The-Stack-<version>-portable.exe` is one file that runs from anywhere, or unzip the `.zip`.
   Put an empty file named `portable` beside the program to keep settings in a `data` folder next to it.
5. Uninstall: Settings > Apps > The Stack. Your settings and library (`%APPDATA%\The Stack`) stay.

## Install (Linux)
- Debian, Ubuntu, Mint: `sudo apt install ./The-Stack-<version>-linux-amd64.deb`, then start "The Stack".
- Any distribution: `chmod +x The-Stack-<version>-linux-x86_64.AppImage && ./The-Stack-<version>-linux-x86_64.AppImage`.
- Flatpak: see `build/flatpak/com.thestack.player.yml` (built by hand).
- Check a download: `sha256sum -c SHA256SUMS.txt` (Linux) or `Get-FileHash <file>` (Windows PowerShell).

## Cut a release (maintainer)
1. Set `version` in `package.json` on main, merge, wait for CI green.
2. Either `git tag v<version> && git push origin v<version>`, or Actions > release > Run workflow with the tag.
3. The workflow builds both systems, installs and removes each package with the smoke scenario in between, and makes a
   **draft** release with the installers and `SHA256SUMS.txt`. Read it, then press Publish.
4. Human check before telling anyone: V3 on a Windows PC (install, play, taskbar buttons, media overlay).
