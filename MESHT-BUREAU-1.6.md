# Mesht 1.6 — Бюро переписки

Release design: an editorial correspondence bureau, not a reskin. User-selected thematic editions, old messages, accounts, personal portraits, saved banners, and shared ROOM data retain their existing formats. No database or server code changes.

## What changed
- New entrance composition, folded-paper mark and launcher icons, typographic system, chat directory, navigation, message layout, writing tray, empty states and reduced-motion behavior.
- Five main and six legacy themes preserved by ID, with original edition-specific illustrations. Eleven 3D correspondence instruments modeled and rendered offline in Blender (source scripts in `design/editions/`): seal, folded panorama, cassette, contact-print frame, book press, telegraph key, air mail, optical bench, bell, field notebook, fan. 11 separate lightweight chat compositions and 11 etched outline motifs; no WebGL requirement. Default art precached, remaining hero renders cached when requested.
- Reorganized accessible settings index, profile cards, avatar/3D-frame studio, banner workspace and in-app confirmations. Existing 100 gallery choices, legacy and custom portraits, saved images preserved.
- ROOM is an interactive orthographic 3D-projected Canvas architectural maquette with new scene, materials, original object treatments and desktop/mobile composition. Presence, consent, storage, permissions, object coordinates and controls retained. Geometry computation cached for interactive performance. Existing ROOM data untouched.
- Redesigned standalone administrative register. Existing admin JWT/role enforcement preserved, client login uses existing email/password API.
- Versioned static UI cache and PWA artwork; old theme preference remains intact; no private data admitted into public static cache.

## Design references
Original interpretation, not copied layouts or assets. Official Impeccable gallery / Neo Mirai, and author-confirmed Codex + Taste examples Ink Club and Orbit:
- https://impeccable.style/gallery/
- https://impeccable.style/cases/neo-mirai/
- https://github.com/Leonxlnx/taste-skill/tree/main/examples/v2.6
- https://emilkowal.ski/ui/you-dont-need-animations

Principles applied: meaningful short, interruptible motion; clear visual hierarchy; purposeful composition; mobile-first access and browser validation. Playwright is a test tool rather than an aesthetic.

## Validation
Six GPT-6.2 Astra Ultra workers: five implementation tracks and one independent QA/reference track. Verified exact integrated runtime `f244491` in isolated MongoDB + Chromium with fictional accounts at 320, 390, 430 and 1280 px; all 11 themes, chat contrast (7.98–16.68:1 in measured messages), real two-account chat, room, profile, settings, old theme persistence, password/account flows, admin role denial and service-worker migration from 1.5. A rare synthetic touch timeout after reconnect was reproduced on a plain HTML button after an unrealistically instantaneous CDP swipe. The runtime was unchanged; the test now emits a normal multi-frame path. The full regression rerun passed and 30 consecutive targeted reconnect/tap cycles passed across 320/390/1280. Physical Android, production calls and real user data were not tested. No database dump was produced.

## Rollback
Named verified code backup `backup/pre-mesht-design-2026-12-22` points exactly to 1.5 production commit `09dc11c2014d13c7debdac88de12755f86258e32`. Revert the 1.6 code release to that baseline if needed, redeploy and re-check service worker; do not revert directly to pre-ROOM 1.4 after ROOM has been used.
