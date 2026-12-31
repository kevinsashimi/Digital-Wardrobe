# The helper on your PC

It lets the wardrobe app use the Hermes image agent on your Windows PC. New items
fill themselves in and get a flat-lay, with no OpenAI key.

```
Phone  -- photo -->  Tailscale  -->  helper (port 8770)  -->  Hermes  -->  image model
Phone  <-- result --                 keeps nothing afterwards
```

## Set it up

You need Hermes, Tailscale and Python on the PC. All three are already there if
the finance app and your image agent run on it.

1. Download the code, once:

   ```powershell
   git clone -b claude/wonderful-fermi-hdwrkc https://github.com/kevinsashimi/Digital-Wardrobe
   ```

2. In that folder, run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File pc-helper\setup.ps1
   ```

   It asks which Hermes agent makes the pictures, says what it will change, and
   waits for a yes.

3. On the phone, install Tailscale, sign in with the same account and switch it on.
4. Scan the square code the setup shows, tap **Connect**, and allow access to
   devices on your network if the browser asks.

On an iPad, paste the connection code in the installed app instead: Settings,
Automatic details and flat-lays.

## What it changes

| Where | What |
|---|---|
| The default agent's `.env` | Opens Hermes's connection for programs on this PC. One Hermes gateway serves every agent, so it is opened there. A copy is kept as `.env.before-wardrobe` |
| The chosen agent's `.env` | Gives that agent a key of its own, if it has none |
| The chosen agent's settings | `platform_toolsets.api_server` becomes `[image_gen, no_mcp]`: only the image tool can be used over that connection. Tools added by plugins are listed under `known_plugin_toolsets.api_server`, which keeps them off there. Its other chats keep their tools |
| The Hermes gateway | Restarted, and started with Windows if it was not |
| Startup folder | One shortcut, "Wardrobe Helper" |
| Tailscale | Port 8443 passes to the helper, for your own devices only |
| `%LOCALAPPDATA%\Wardrobe-Helper` | Settings, log, and photos while they are being worked on |

The finance app is not touched. Its Funnel stays on port 443.

## Safety

- The helper accepts only requests to describe a garment photo, to make its flat-lay, to find
  out which photos show the same item,
  and to put outfits together for an event from a list of item details and what your profile says, without your name. The
  instructions to the AI are fixed. The key to Hermes never leaves the PC.
- The connection code is a password. Do not post it. `python pc-helper\helper.py newcode`
  replaces it and disconnects every device.
- `setup.ps1 -Public` opens it through Tailscale Funnel, so the phone needs no
  Tailscale app. Anyone could then reach the helper, with only the code in the way.
  Running `setup.ps1` again keeps it that way. `setup.ps1 -Private` goes back.
- `tailscale serve reset` and `tailscale funnel reset` close this **and** the
  finance app. Use `setup.ps1 -Remove`, which closes only this.
- Photos leave the PC for whichever image service Hermes is set to use.

## Many photos at once

The helper describes up to 10 photos and makes up to 50 flat-lays at the same time. Hermes
must allow both together, and allows 10 unless told otherwise:

```powershell
hermes config set gateway.api_server.max_concurrent_runs 60
```

If Hermes allows less, or ChatGPT refuses, nothing is lost: the helper does fewer at a time
and tries again. To change the numbers, add `"draw_at_once"` or `"quick_at_once"` to the
helper's `config.json` and restart it. `hermes -p <agent> usage` shows how much of the
ChatGPT allowance is left.

## If something is wrong

```powershell
python pc-helper\helper.py check
```

| It says | Do this |
|---|---|
| Hermes is not running | Run `setup.ps1` again. To look closer: `hermes -p default gateway status` |
| Hermes did not accept the key | Run `setup.ps1` again |
| The image tool is OFF | Turn on image generation for the agent with `hermes -p <agent> tools` |
| Also open: ... | Hermes allows more than pictures. Run `setup.ps1` again |
| An OLD helper is still running | Restart the PC. The new one starts by itself |
| Helper not running | Run `setup.ps1` again, or see `helper.log` in the folder above |

| On the phone | Do this |
|---|---|
| "Your PC did not answer" | Is the PC awake? Is Tailscale switched on, on the phone? |
| It still does not answer | On the connect page, tap **Test the address**. "wrong code" means the PC is reachable and the browser is blocking the app: allow Local network access in its site settings |
| Settings says the helper needs an update | Double-click `pc-helper\update.cmd` on the PC. Waiting items continue by themselves |
| Another VPN or ad blocker is on | Android runs one VPN at a time, so it switches Tailscale off. Pause it, or use `setup.ps1 -Public` |
| The picture is of a different garment | Update Hermes. Older versions ignored the photo |

## Update it

Double-click `pc-helper\update.cmd`, or run it in the folder:

```powershell
pc-helper\update.cmd
```

It downloads the newest version and sets it up again, with the same agent and
without questions. Connected devices stay connected. To use another agent, run
`pc-helper\update.cmd -Agent <name>`.
