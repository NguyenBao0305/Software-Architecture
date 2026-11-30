FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
COPY src src
RUN mvn -B package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/target/tmc-attendance-0.1.0.jar /app/tmc.jar
ENTRYPOINT ["java", "-jar", "/app/tmc.jar"]
