FROM node:20-alpine

WORKDIR /app

COPY package*.json ./

# Install all dependencies for build
RUN --mount=type=cache,target=/root/.npm npm install --no-audit --no-fund

COPY . .

# Build the React app
RUN npm run build

ENV PORT=3000
EXPOSE 3000

# Serve the static build folder
CMD ["npx", "serve", "-s", "dist", "-l", "tcp://0.0.0.0:3000"]
