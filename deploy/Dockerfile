FROM eclipse-temurin:8-jre

ENV TZ=Asia/Shanghai \
    JAVA_OPTS="-Xms256m -Xmx512m"

WORKDIR /app
COPY shangxiang-server.jar /app/shangxiang-server.jar

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/shangxiang-server.jar \"$@\"", "--"]
