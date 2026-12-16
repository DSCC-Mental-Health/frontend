# DSCC Mental Health — Mobile

React Native app built with [Expo](https://expo.dev) (SDK 57) and
[Expo Router](https://docs.expo.dev/router/introduction/).

## Getting started

```bash
npm install
npm run web
```

## Backend

The API lives in the [`backend`](https://github.com/DSCC-Mental-Health/backend)
repo (Express + Supabase).

Before starting Expo, configure the public Clerk application identifier and API address described in `.env.example`. Keep all server credentials on the backend. See the [team docs](https://weejovan.gitbook.io/mental-health-dscc/) and the review build’s onboarding and migration notes.

Run `npm test`, `npm run lint` and `npx expo export --platform web --clear` before review.
