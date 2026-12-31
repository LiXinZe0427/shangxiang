FROM eclipse-temurin:8-jre

ENV TZ=Asia/Shanghai \
    JAVA_OPTS="-Xms256m -Xmx512m"

WORKDIR /app
COPY shangxiang-server.jar /app/shangxiang-server.jar

# 微信云托管会注入 PORT 环境变量，Spring Boot 通过 server.port=${PORT:3000} 自动跟随
EXPOSE 3000

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/shangxiang-server.jar \"$@\"", "--"]
