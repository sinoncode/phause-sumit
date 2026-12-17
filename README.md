# Phause Simulation

**Phause** is a phishing simulation platform that helps organizations train their employees to recognize and avoid phishing attacks. It provides a safe environment for users to practice identifying phishing emails, links, and other malicious content.

Built with **React 19 + TypeScript** on **Vite**, and styled with **Tailwind CSS v4**.

## Requirements

- **Node.js 18+** (includes npm)

## Getting started

From the project's frontend folder (`react/`), run:

1. **Install dependencies**

```bash
npm install
```

2. **Start the dev server** (hot reload)

```bash
npm run dev
```

3. **Create a production build** (outputs to `dist/`)

```bash
npm run build
```

4. **Preview the production build locally**

```bash
npm run preview
```

For organization workspaces on subdomains, set `VITE_TENANT_BASE_DOMAIN` to the
frontend's root hostname in Vercel (for example, `phause-sumit.vercel.app`).
Configure the Vercel project and DNS provider to serve the wildcard
`*.phause-sumit.vercel.app` domain. Organization signup returns a workspace URL;
email verification transfers the session to that subdomain.

## Disclaimer

Phause is intended for **authorized security awareness training only**. Run simulations only with the knowledge and approval of your organization.