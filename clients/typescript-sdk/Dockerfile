FROM node:26-slim
WORKDIR /app
COPY package.json /app/package.json
RUN npm install --omit=dev --no-audit --no-fund --loglevel=error \
 && { echo "node $(node --version)"; echo "@anthropic-ai/sdk $(node -p "require('./node_modules/@anthropic-ai/sdk/package.json').version")"; echo "packages: $(grep -c '"node_modules/' node_modules/.package-lock.json)"; } > /toolchain.txt
COPY client.ts /app/client.ts
ENTRYPOINT ["node", "/app/client.ts"]
