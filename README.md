# Stoodley

AI study app: upload class material and get notes, flashcards, quizzes, written tests, lessons, podcasts and a tutor. Built for iPhone, Android and the web on one shared Supabase database.

## Layout

```
apps/mobile      Expo (React Native) app for iPhone and Android
apps/web         Next.js web app
packages/core    Shared types, validation, queries and study logic
packages/tokens  Brand colours, fonts and spacing from the design files
supabase/        Database migrations and functions (from Phase 1)
```

## Getting started

```bash
npm install
npm run mobile   # start the phone app, then scan the QR code with Expo Go
npm run web      # start the web app at http://localhost:3000
```

### Preview on your phone

1. Install **Expo Go** from the App Store or Google Play.
2. Run `npm run mobile` and scan the QR code (iPhone: Camera app; Android: Expo Go).
3. Your phone and computer must be on the same Wi-Fi. If they aren't, run `npm run mobile -- --tunnel`.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
```

## Build plan

The phased plan, tech stack and agent roles are on the shared plan page.
