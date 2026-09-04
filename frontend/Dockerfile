FROM node:20-alpine

WORKDIR /app

# Copy dependency manifests
COPY package*.json ./

# Install production dependencies
RUN npm install --omit=dev --no-audit --no-fund

# Copy application files
COPY . .

ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
