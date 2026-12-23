# Zigbee Mesh Card

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Validate](https://img.shields.io/github/actions/workflow/status/Thoky81/ha-zigbee-mesh-card/validate.yml?branch=main&label=validate)](https://github.com/Thoky81/ha-zigbee-mesh-card/actions/workflows/validate.yml)
[![Release](https://img.shields.io/github/v/release/Thoky81/ha-zigbee-mesh-card)](https://github.com/Thoky81/ha-zigbee-mesh-card/releases)
[![Buy me a beer](https://img.shields.io/badge/Buy%20me%20a%20beer-Ko--fi-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/T6Y62BTXSZ)

A Home Assistant dashboard card that draws your Zigbee mesh, **ZHA and Zigbee2MQTT**, as seen from the coordinator. See at a glance which router each device hangs on, how many hops it is away, where the weak links are and which batteries are running low.

<img src="https://raw.githubusercontent.com/Thoky81/ha-zigbee-mesh-card/main/images/tree.png" width="820" alt="Tree layout: coordinator on the left, routers and their end devices to the right, links coloured by LQI">

**[▶ Try it in your browser](https://thoky81.github.io/ha-zigbee-mesh-card/preview.html)**: the card with a made-up demo home and a simulated Home Assistant.

## Features

- **Three layouts**, switchable in the card header (remembered per browser):
  - **Tree**: coordinator on the left, routers and their end devices to the right.
  - **Radial**: coordinator in the centre, one ring per hop.
  - **List**: an indented list with LQI bars and battery levels; works well on a phone.
- **Both networks** on one card: ZHA and Zigbee2MQTT, switchable in the header.
- **Link quality colours** (LQI ≥150 / 90–149 / 50–89 / <50) on every link and node.
- **Search** by device name, area, model or battery type. The card scrolls to the first match and shows how many there are (`1/4`); **Enter** jumps to the next one.
- **Follow a route**: select a device and its path to the coordinator lights up while the rest of the mesh fades.
- **Filter chips**: routers, end devices, max hops, weak links, no parent, unavailable, low battery. One click shows only those devices plus their path to the coordinator.
- **Device details** on click: model, area, hops, link LQI, battery and parent, with buttons to collapse the branch or open the Home Assistant device page.
- **Batteries**: level and battery type (for example `2× AA`, `CR2032`) for battery devices; unavailable devices show their last known level from history.
- **Zoom and pan**: mouse wheel or trackpad pinch zooms the tree and radial layouts, drag the background to move. **⤢** fits the whole mesh into view, and the card always opens with the coordinator in view.
- **Live**: availability and battery levels follow Home Assistant while the card is open, no refresh needed.
- **Keyboard**: Tab moves through the devices, Enter selects, ← / → fold a branch, Esc clears the selection, search or filter.
- **Old scan warning**: a Zigbee2MQTT map older than a week is flagged, so you know when to scan again.
- **Panel views**: in a panel view the card fills the window.
- **Languages**: English, Czech and Slovak, picked from your Home Assistant language (or set `language:`).

| Radial with a selected device (dark theme) | List (phone) |
|---|---|
| <img src="https://raw.githubusercontent.com/Thoky81/ha-zigbee-mesh-card/main/images/radial.png" width="440" alt="Radial layout with one ring per hop"> | <img src="https://raw.githubusercontent.com/Thoky81/ha-zigbee-mesh-card/main/images/list.png" width="260" alt="List layout with LQI bars and battery levels"> |

<img src="https://raw.githubusercontent.com/Thoky81/ha-zigbee-mesh-card/main/images/search.png" width="820" alt="Search for TRV: four matches highlighted, the current one outlined, 1/4 shown in the search box">

<img src="https://raw.githubusercontent.com/Thoky81/ha-zigbee-mesh-card/main/images/z2m.png" width="820" alt="Zigbee2MQTT network after a scan, dark theme">

## Requirements

- Home Assistant with **ZHA** and/or **Zigbee2MQTT** (Zigbee2MQTT through the MQTT integration).
- An **admin** user: the card reads ZHA and MQTT data through admin-only WebSocket commands. Other users see a short notice instead.
- Only one of the two? Fine: the card says which integration isn't set up and opens the network you have.

## Installation

### Marketplace (Home Assistant 2026.11 and later)
1. **Settings → Marketplace → Add from link** (adding a repository by link needs a GitHub account connected in the Marketplace).
2. Paste `https://github.com/Thoky81/ha-zigbee-mesh-card` and install **Zigbee Mesh Card**.
3. Reload the browser page. The dashboard resource is added automatically.

### HACS (Home Assistant 2026.10 and older)
[![Open in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Thoky81&repository=ha-zigbee-mesh-card&category=plugin)

1. HACS → ⋮ → **Custom repositories**
2. Add `https://github.com/Thoky81/ha-zigbee-mesh-card`, type **Dashboard** (older HACS: **Lovelace**)
3. Install **Zigbee Mesh Card**, then reload the browser page.

### Manual
1. Copy `zigbee-mesh-card.js` to `/config/www/zigbee-mesh-card/`.
2. **Settings → Dashboards → ⋮ → Resources → Add**: URL `/local/zigbee-mesh-card/zigbee-mesh-card.js?v=1`, type *JavaScript module*. Raise `?v=` after every update so browsers load the new file.

## Configuration

The card works without options. It fits best in a **panel** or **sections** view with the full width. All options can be set in the card editor (recent Home Assistant versions) or in YAML:

```yaml
type: custom:zigbee-mesh-card
networks: [zha, z2m]      # or just zha / z2m
view: tree                # default layout: tree | radial | list
z2m_base_topic: zigbee2mqtt
height: auto              # px, 'fill' (to the bottom of the window) or 'auto' (fill in a panel view, else 600 px)
title: ''                 # default "Zigbee mesh"
language: ''              # en | cs | sk, default: your Home Assistant language (English when there is no translation)
battery_library: true     # look up battery types in the Battery Notes library (see below)
battery_low: 20           # % at or below which a battery counts as low
wheel_zoom: true          # false = the mouse wheel scrolls the page as usual
```

| Option | Default | Description |
|---|---|---|
| `networks` | `[zha, z2m]` | Which networks the card offers. |
| `view` | `tree` | Layout shown first. The viewer's own choice in the header is remembered per browser. |
| `z2m_base_topic` | `zigbee2mqtt` | Zigbee2MQTT MQTT base topic. |
| `height` | `auto` | Card height in px, `fill` or `auto`. |
| `title` | `Zigbee mesh` | Card title. |
| `battery_library` | `true` | Download the Battery Notes device library to show battery types. `false` keeps the card offline. |
| `battery_low` | `20` | Low battery threshold in %. |
| `wheel_zoom` | `true` | Mouse wheel zooms the tree and radial layouts. Turn off on a scrolling dashboard. |

## Where the data comes from

Everything goes through Home Assistant, so the dashboard needs no Zigbee2MQTT token.

- **ZHA:** the `zha/devices` WebSocket command (neighbor tables with relationship and LQI, and routing tables). Loads when the card opens.
- **Zigbee2MQTT:** the card publishes `<base_topic>/bridge/request/networkmap` (`type: raw`, `routes: false`) with `mqtt.publish` and reads the answer through the WebSocket `mqtt/subscribe` command. Press **Scan** to run one. A scan takes a few minutes on a large network (about 3 minutes for 170 devices); the network keeps working meanwhile. Keep the card open until it finishes: if the connection to Home Assistant drops during the scan (Home Assistant restarts, the phone locks, the app reconnects), the card says the scan was interrupted, and you press **Scan** again. The last result is cached in the browser. A map loaded on the Zigbee2MQTT frontend's own Network map page is not picked up by the card.
- **Names and areas:** the Home Assistant device registry.
- **Availability:** from the network data, then live from the device's own ZHA or MQTT entities: a device whose entities are all unavailable counts as offline.
- **Battery level:** the device's own `sensor` with `device_class: battery` (or a battery-low `binary_sensor`).
- **Battery type:** a [Battery Notes](https://github.com/andrew-codechimp/HA-Battery-Notes) battery-type entity when that integration is set up. Otherwise the card downloads the Battery Notes device library once a week from GitHub (via jsDelivr) and matches manufacturer, model, model ID and hardware version with the same rules Battery Notes uses. Set `battery_library: false` to stay offline.

## How the tree is built

Zigbee routers have no fixed parent; traffic takes whatever path the mesh chooses. The tree is therefore partly an estimate:

- **End devices** hang under the router whose neighbor table lists them as `Child` (or the router they list as `Parent`). If several do, the strongest link wins. This is their real parent.
- **Routers** are placed on their best path to the coordinator: the cheapest path over router-to-router links, where a weak link costs much more than an extra hop. For ZHA, a router's own routing table entry towards the coordinator is used instead when it has one.
- **No known parent** collects devices that no router reports. Sleepy end devices and routers that don't answer neighbor-table requests are the usual cases.

## Development

- `preview.html` runs the card with a fake `hass` object (ZHA via `callWS`, a simulated 4 s Z2M scan) and the made-up home in `demo/fixture.js`. Serve the folder (`python3 -m http.server`) and open `/preview.html`. `?view=tree|radial|list&net=zha|z2m` shows one card, `?lang=cs` switches the language.
- `node tools/make_demo_fixture.mjs` regenerates the demo home.
- To test with your own network, save it with `HA_WS=ws://homeassistant.local:8123 node tools/fetch_test_fixture.mjs <file-with-long-lived-token>` (writes the git-ignored `data/fixture.js`) and open `preview.html?real`.

## Support

If this card helps you, you can buy me a beer 🍺 Thank you!

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/T6Y62BTXSZ)

## License

[MIT](LICENSE)
