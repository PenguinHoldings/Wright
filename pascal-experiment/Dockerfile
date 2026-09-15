# Wright Pascal web — production runtime.
# Multi-stage build from pascal-experiment/ using the standalone output.
# Context must be pascal-experiment/ so ../frontend/public is never copied in.
# The 1.23 GB local asset/texture tree stays out of this image; browsers load
# models/textures directly from R2 via NEXT_PUBLIC_* CDN bases.

FROM node:22-alpine AS base
WORKDIR /app

# ---- deps ----
FROM base AS deps
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci

# ---- builder ----
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# NEXT_PUBLIC_* are embedded at build time for direct browser CDN delivery.
ARG NEXT_PUBLIC_ASSET_BASE_URL=https://pub-6a5ec0626cef487fb5c92d8b78813df3.r2.dev
ARG NEXT_PUBLIC_TEXTURE_BASE_URL=https://pub-6a5ec0626cef487fb5c92d8b78813df3.r2.dev
ARG NEXT_PUBLIC_SUPABASE_URL=
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=
ARG NEXT_PUBLIC_OPENROUTER_MODEL=
ARG WRIGHT_API_ORIGIN=http://127.0.0.1:8000
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_ASSET_BASE_URL=$NEXT_PUBLIC_ASSET_BASE_URL \
    NEXT_PUBLIC_TEXTURE_BASE_URL=$NEXT_PUBLIC_TEXTURE_BASE_URL \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_OPENROUTER_MODEL=$NEXT_PUBLIC_OPENROUTER_MODEL \
    WRIGHT_API_ORIGIN=$WRIGHT_API_ORIGIN
RUN npm run build

# ---- runner ----
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 --ingroup nodejs nextjs

# Standalone server + static assets + public/. No source, no node_modules root,
# and never ../frontend/public.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs
EXPOSE 3000
CMD ["sh", "-c", "node server.js -p ${PORT:-3000}"]
