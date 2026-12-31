# 香云柱后端 · 微信云托管 / Docker 通用镜像
# 多阶段构建：联网拉取 Maven 依赖编译出 jar，运行镜像只保留 JRE + jar
FROM maven:3.9-eclipse-temurin-8 AS build
WORKDIR /build
COPY server/pom.xml ./pom.xml
COPY server/src ./src
RUN mvn -B -q -DskipTests package

FROM eclipse-temurin:8-jre
ENV TZ=Asia/Shanghai \
    JAVA_OPTS="-Xms256m -Xmx512m" \
    PORT=80
WORKDIR /app
COPY --from=build /build/target/shangxiang-server.jar /app/shangxiang-server.jar

# 微信云托管会把「端口」配置注入为 PORT 环境变量，Spring Boot 通过 server.port=${PORT:3000} 自动跟随
EXPOSE 80

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/shangxiang-server.jar \"$@\"", "--"]
