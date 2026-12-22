# Mesht 1.7 — сообщества Бюро переписки

## Changes

- **Groups:** live cover and emblem preview; clear privacy and friend-selection controls, member register, editing and invitation flows. Real shared agenda with up to five topics and resolved markers; members see updates and only the owner can edit. Version checks prevent competing edits from silently overwriting one another. Public groups are discoverable and joinable, but message history and agenda require membership.
- **Channels:** editorial publication desk, preview, cover and emblem, up to six customizable rubrics, per-publication rubric and filtering with paginated history. Legacy publications still appear in the full feed. Improved publishing/reader states, subscription controls, comments, draft retention after network errors, and deletion feedback. Channel author actions are server-authorized.
- **Identities:** 30 original engraved dies in three distinct sets (personal, group, channel), ten paper backgrounds and ten frames, making 1,000 combinable marks for each set. Existing personal portraits, 3D rims, emoji, photos and supported historical raster references remain readable and selectable. New marks use bounded versioned SVG routes with no user-supplied SVG or external URL allowed on writes.
- **Covers:** 20 new 3D-print plates in four series (Плетение, Ордер, Натура, Орбиты), 120 templates counting the untouched original 100. Original Blender source/rendering composition included. The four lightweight WebP sheets are loaded only as needed. Cover comparison, reversible preview, keyboard navigation, error handling and community cover selection. The new sheets total approximately 595 KB; previous saved banners retained.
- **Security and persistence:** member-only group history/agenda/roster, literal scoped search, bounded identity/media inputs, owner-only editorial controls, safe nickname colour and DOM handling. Existing valid colours are retained; legacy invalid colour values get a display fallback. Channel ownership now binds to the account identity for new channels; account deletion removes editorial/subscription rights without transferring them to a new account with the same handle. Published material is preserved. No production migration or real-account test writes were performed.
- **PWA:** versioned public assets and lazy art cache; authenticated API and private files do not enter the public cache. Existing locally selected theme continues to work.

## Collaboration & validation

Main implementation: GPT-6.3 Astra Ultra (local checkpoint d5f42b6). When the five-hour allowance reached zero, six GPT-6.2 Astra Ultra workers completed and reviewed the implementation: groups, channels, marks, banners, independent end-to-end testing and security. Applied the Emil Kowalski, Impeccable, Taste and Playwright design/QA principles from the previous release. Tests use disposable MongoDB, synthetic accounts and Chromium at 320/390/430/1280, not physical Android. Real Render cross-network media/calls were not tested. No dependency changes.

## Backup and rollback

Verified code backup `backup/pre-mesht-communities-2026-12-22` points to exact production 1.6 commit `5213f292e920830619dd2503236131341932d574`. No production database snapshot was created. 1.7 adds fields and immutable ownership behavior; do **not** indiscriminately roll back security fixes or rewrite existing databases. If a rollback is required after 1.7 data is created, preserve data and access-control fixes, and use a tested forward repair or UI-only revert rather than restoring old authorization logic.
