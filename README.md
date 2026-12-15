# NFSU2 Sticker Widget Maker

**Live: https://nfsu2-widget-maker.vercel.app**

A single-page website for Underground 2 Revived players: drop up to 8 stickers or GIFs, optionally make their backgrounds transparent, place and size each one on a mock game screen, and download one in-game widget (`.zip` or single `.html`) to install from **Mods → Widgets → Add widget**. Everything runs in your browser; images are never uploaded.

## Commands

```
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (vitest)
npm run test:runtime  # the generated widget in headless Chrome with a mock SDK
npm run e2e        # build, then the whole page in headless Chrome
E2E_URL=https://nfsu2-widget-maker.vercel.app npx vitest run --config vitest.e2e.config.ts  # against the live site
npm run lint       # eslint + tsc
npm run build      # production build → dist/
```

See `SPEC.md` for the full specification and `tasks/` for the plan.
