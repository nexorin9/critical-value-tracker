# 检验危急值流转时间轴追踪器 - Docker 镜像
# 多阶段构建，优化镜像大小

# 阶段 1: 构建阶段
FROM node:20-alpine AS builder

WORKDIR /app

# 复制 package 文件
COPY package*.json ./
COPY tsconfig.json ./

# 安装依赖
RUN npm ci --only=production=false

# 复制源代码
COPY src/ ./src/
COPY templates/ ./templates/
COPY config/ ./config/

# 构建 TypeScript
RUN npm run build

# 阶段 2: 生产阶段
FROM node:20-alpine AS production

WORKDIR /app

# 设置 Node.js 环境
ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=512"

# 复制 package 文件
COPY package*.json ./

# 只安装生产依赖
RUN npm ci --only=production && \
    npm cache clean --force

# 从构建阶段复制构建产物
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/templates ./templates
COPY --from=builder /app/config ./config

# 创建数据目录
RUN mkdir -p /app/data /app/logs /app/output

# 创建非 root 用户
RUN addgroup -g 1001 -S cvtgroup && \
    adduser -S cvtuser -u 1001 -G cvtgroup && \
    chown -R cvtuser:cvtgroup /app

USER cvtuser

# 健康检查
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "console.log('healthy')" || exit 1

# 默认入口
ENTRYPOINT ["node", "dist/cli/index.js"]

# 默认命令（显示帮助）
CMD ["--help"]
