# Runs the Next.js dev server, the same way the README runs the app locally.
# ponytail: dev server, so NEXT_PUBLIC_* can be set when the container starts. For a production
# image, pass them as build arguments and switch to `next build` + `next start`.
FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]
