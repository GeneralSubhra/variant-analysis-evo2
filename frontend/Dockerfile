# Runs the Next.js dev server, the same way the README runs the app locally.
# ponytail: dev server, so NEXT_PUBLIC_* can be set when the container starts. For a production
# image, pass them as build arguments and switch to `next build` + `next start`.
FROM node:20-slim
WORKDIR /app
# The dev server writes .next into /app, so the unprivileged user has to own it.
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
COPY --chown=node:node . .
ENV NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]
