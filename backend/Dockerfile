FROM node:22-bookworm-slim

WORKDIR /app

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY package*.json ./
RUN npm ci --omit=dev

# Install Playwright Chromium and OS shared libraries for Playwright, axe-core, and Lighthouse
RUN npx playwright install --with-deps chromium

COPY src ./src

RUN mkdir -p data uploads

ENV NODE_ENV=production
ENV PORT=10000
ENV NODE_OPTIONS="--max-old-space-size=160"

EXPOSE 10000

CMD ["node", "src/server.js"]

