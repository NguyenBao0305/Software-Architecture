FROM node:22-alpine
WORKDIR /app
COPY contracts ./contracts
COPY apps/turnstile-simulator ./apps/turnstile-simulator
RUN mkdir -p node_modules/@tmc /state && ln -s /app/contracts node_modules/@tmc/contracts && chown node:node /state
USER node
CMD ["node", "apps/turnstile-simulator/src/main.ts"]
