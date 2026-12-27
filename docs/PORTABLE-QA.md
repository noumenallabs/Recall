# Portable runtime QA

Pinned runtime: Next.js 16.5.0, React 19.3.1, Better Auth 1.7.29, Node PostgreSQL client 8.23.1 and Nodemailer 10.6.3. No active Supabase client or identity dependency. PostgreSQL server exercised: 17.12.

- `npm run check`: 8 SQL/registry checks; optimized Next.js build and type checking passed.
- `npm run test:e2e`: 2 passed (mobile/desktop fixture, checklist, scoped decisions, keyboard, automated accessibility).
- `npm run test:e2e:staging`: 3 passed on native PostgreSQL and loopback SMTP. A pre-invited student receives an OTP but cannot see the queue. A verified reviewer receives an OTP, signs in, sees the item and evidence links, writes a checked decision, reloads to see it persisted and signs out. An uninvited address receives no mail or access. The fixture also asserts denial of cross-schema reads, user creation from the auth login, and draft or release execution from the reviewer login.
- Browser screenshots in the artifact's `qa/` directory use synthetic data. The desktop image is the fixture view; mobile staging images are from the real local authentication flow.

No hosted infrastructure, actual account, external email, clinical content or production readiness verified by these runs. The app is M0; medical lead and staging are open.
