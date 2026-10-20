# Wright web — Next.js standalone, built from the monorepo root (engine + data are workspace deps).
#   docker build -f app/Dockerfile -t wright-web .
# NEXT_PUBLIC_* and WRIGHT_API_ORIGIN are read at build time (inlined / baked into the /api rewrite).
FROM node:22-slim AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
COPY engine/package.json engine/
COPY app/package.json app/
RUN npm ci --no-audit --no-fund
COPY data data
COPY engine engine
COPY app app
ARG WRIGHT_API_ORIGIN
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_TEXTURE_BASE_URL
ARG NEXT_PUBLIC_CONTACT_EMAIL
RUN npm run build -w app

FROM node:22-slim
WORKDIR /srv
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /repo/app/.next/standalone ./
COPY --from=build /repo/app/.next/static ./app/.next/static
COPY --from=build /repo/app/public ./app/public
USER node
EXPOSE 3000
CMD ["node", "app/server.js"]
