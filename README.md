# PrepRoute Test Management

PrepRoute is a React + TypeScript test-management frontend for creating tests, adding MCQ questions, previewing, and publishing assessments.

## Installation

```bash
corepack enable
yarn install
yarn dev
```

The local dev server runs on `http://127.0.0.1:5173`.

## Build

```bash
yarn build
yarn preview
```

`yarn build` runs TypeScript project checks and creates the production bundle in `dist/`.

## Environment Variables

Copy `.env.example` to `.env` and set the backend origin for local development:

```bash
VITE_API_BASE_URL=/api
VITE_BACKEND_URL=https://your-backend.example.com
```

`VITE_API_BASE_URL` controls the Axios base URL used by the application. `VITE_BACKEND_URL` is used by the Vite dev proxy.

## Folder Structure

```text
src/
  api/         Axios client and auth token storage
  hooks/       Shared React hooks
  pages/       Route-level screens
  services/    API service modules and API type mapping
  store/       Zustand state
  ui/          App shell and reusable UI components
  styles.css   Tailwind component layer and responsive styles
```

## Architecture

The app keeps route-level concerns in `src/pages`, API calls in `src/services`, and shared visual primitives in `src/ui`. Axios is centralized in `src/api/client.ts` for auth headers, request timeout, and friendly error messages. Zustand is used only for shared builder rail state, keeping form state local through React Hook Form and Zod validation.

## Libraries Used

- React and React DOM
- TypeScript
- React Router
- Zustand
- React Hook Form
- Zod
- Axios
- Tailwind CSS
- Lucide React
- React Hot Toast

## Features

- Protected dashboard and test creation flow
- Test list with statistics, search, pagination, empty state, retry state, and guarded delete
- Test detail form with validation and unsaved-change protection
- MCQ creation, editing, deletion, CSV import, ordered navigation, and persisted bulk save
- Preview plus immediate or scheduled publishing with server-confirmed status updates
- Skeleton loading states across dashboard, forms, question list, and preview
- Global error boundary and production 404 screen
- Friendly API error handling for auth, permissions, validation, missing resources, server errors, network errors, and timeouts
- Responsive layout for mobile, tablet, and desktop

## Deployment

Build the static app with `yarn build`, then deploy the generated `dist/` directory to any static hosting provider. Configure the host to serve `index.html` for unknown routes so React Router can handle client-side navigation.

## Technical Decisions

- React Hook Form and Zod keep field state and validation local to each form.
- A centralized Axios client owns authentication headers, timeouts, and normalized user-facing errors; resource services own their API DTOs.
- Zustand is limited to the cross-route question rail. Dashboard and form state remain local.
- Questions are staged locally, then new and edited records are persisted through their dedicated endpoints before the test relationship is updated.
- Responsive behavior uses the existing Tailwind design tokens and controlled overflow for tables and the question rail.
- Unsaved-change protection covers refreshes, links, programmatic navigation, and browser history without introducing another state library.
