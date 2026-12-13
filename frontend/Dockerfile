# Runs the Next.js dev server, the same way the README runs the app locally.
# ponytail: dev server instead of `next build` + `next start`, because the production build
# currently stops on ESLint errors. Switch to a built image once `npm run check` passes.
FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]
