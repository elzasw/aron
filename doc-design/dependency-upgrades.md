# Dependency upgrades

The working plan for keeping ARON's dependencies current: where they stand
and what to do next.

**How to keep this document:** it describes the present and the next steps,
never the past. When a step is done, delete it here in the same commit, and
update any statement elsewhere in this document that the step changed. Do not
mark steps as done and do not record what was upgraded; Git keeps that. When a
new upgrade becomes worth doing, add it as a step.

Latest versions last checked on **2026-12-17**, on Maven Central and the npm
registry. To refresh them, run `mvn versions:display-dependency-updates
versions:display-plugin-updates` at the root, and `npm outdated` in `aron-ui/`
and `api/`.

## Where we stand

- **Spring Boot 3.5 is past its open-source end of life** (30 June 2026; the
  [last OSS release was 3.5.16](https://spring.io/blog/2026/06/25/spring-boot-3-5-16-available-now/)).
  Fixes to Spring, Tomcat, Hibernate and the rest of the BOM now reach 3.5 only
  through commercial support. Moving to Boot 4.2 (step 8) is therefore the one
  upgrade that is not optional. The other steps either prepare for it or are
  cheap enough to do on the way.
- The frontend is current within its majors. It is behind by one or more
  majors on React, Vite/vitest and i18next.

## Next steps

Steps 1–5 stay within the current version lines, carry little risk, and also
suit a 2.0.x release branch. Every step a deployment can notice adds its
changelog entry in the same commit (CLAUDE.md, "Documentation").

### 1. file-transfer 2.2 together with CXF 4.1.10

- **file-transfer 2.0 → 2.2.** 2.2 no longer brings a logging binding.
  `slf4j-reload4j` + `reload4j` is a second SLF4J provider next to Logback:
  Logback wins only by classpath order, and if reload4j won instead, Spring
  Boot would refuse to start. 2.2 also no longer brings Jetty 12, which ARON
  never used because the endpoint is published on our own CXF servlet bus.
- **CXF 4.0.0 → 4.1.10, in the same commit.** 2.2 is built on CXF 4.1.10, and
  every `org.apache.cxf` artifact must be on 4.1.x. Taking 2.2 without this
  change mixes CXF 4.0.0 (the two artifacts declared here) with 4.1.10
  (`cxf-rt-features-logging` from the library). CXF 4.0.x is end of life:
  advisories published in 2026 are fixed only in 4.1.x and 4.2.x. 4.0.0 is also
  affected by
  [CVE-2025-23184](https://cxf.apache.org/security-advisories.data/CVE-2025-23184.txt),
  a denial of service through the temporary files of large messages, which is
  the file-transfer upload path.
- **Import `org.apache.cxf:cxf-bom` (`${cxf.version}`)** into the root
  `dependencyManagement` instead of pinning the two artifacts. That way no CXF
  module arriving transitively can drift to another version again.
  `cxf-codegen-plugin` keeps `${cxf.version}`.
- **Done when:** the runtime dependency tree of `aron-core` contains no
  `reload4j`, `slf4j-reload4j`, `org.eclipse.jetty` or
  `cxf-rt-transports-http-jetty`, and has exactly one CXF version. The SOAP
  tests (`SoapPortServingTest`, `ApuManagementTest`) pass, and a transfer from
  Transfagent succeeds against a test deployment.
- **Changelog:** `Fixed`, CXF security fixes (CVE-2025-23184).

### 2. Spring Boot 3.5.11 → 3.5.16

This is the last OSS release of 3.5. It brings Spring Framework 6.2.19,
Tomcat 10.1.55, Hibernate 6.6.53, Jackson 2.21.4 and PostgreSQL JDBC 42.7.11.
It is a bridge only: nothing comes after it. If Boot 4 is delayed, override
managed versions whose own line is still maintained, such as PostgreSQL JDBC
(42.7.15) and Hibernate 6.6 (6.6.59).

### 3. Replace springdoc with `swagger-annotations-jakarta`

`springdoc-openapi-starter-common` (2.8.6) is used only for its annotations,
in the generated interfaces and in `RedirectApi`, `ReferencedFileRS` and
`TileRS`. `io.swagger.core.v3:swagger-annotations-jakarta` is all the code
needs. springdoc 2.x works only with Boot 3, so it would have to move to 3.x
for Boot 4 anyway. Its `jackson-dataformat-yaml` goes with it, which is
harmless: the configuration loaders read YAML through SnakeYAML.

### 4. Remove Guava

Guava 31.1-jre is used at 8 call sites:

- `Iterables.partition` (6 sites) becomes a small helper of our own. Do not
  rely on commons-collections4, which arrives only transitively.
- `UrlEscapers.urlFragmentEscaper` (3 sites, `filename*` of downloads) becomes
  Spring's `ContentDisposition` builder. This also fixes the encoding: the
  fragment escaper leaves `'`, `;`, `,` and `=` unescaped, which RFC 5987
  forbids.

31.1 is flagged by vulnerability scanners (CVE-2023-2976, CVE-2020-8908). The
affected code is not reachable from ARON, but the finding repeats in every scan.

### 5. Patch and minor bumps within current lines

Backend and build:

- Lucene 10.5.0 → 10.6.1. Same major, so persisted indexes stay readable and
  no layout version bump is needed.
- Kryo 5.6.2 → 5.7.1. Kryo keeps the serialized form compatible within a major
  version. Still, verify by reading a blob written by 5.6, because `apu.result`
  is never migrated.
- The Elasticsearch server in the `es-it` profile, 9.5.1 → 9.6.0.
- openapi-generator 7.24.0 → 7.28.0. Regenerate and review the diff of the
  generated sources: the discriminator shape is load-bearing (root pom
  comment).
- frontend-maven-plugin 1.15.1 → 2.0.2 (a major; check the plugin
  configuration), maven-release-plugin 3.1.1 → 3.3.1, build-helper 3.6.0 →
  3.9.0, Maven wrapper 3.9.8 → 3.10.3 (keep it aligned with the build image).

Frontend (`aron-ui`):

- Refresh the lockfile within the declared ranges: Fluent UI 9.75.3, icons
  2.0.348, TanStack Query 5.108.8, react-router 7.18.8, openseadragon 6.1.1,
  typescript-eslint 8.76.0, axe-core 4.14.1. A newer axe-core may report new
  violations; that is what it is for.
- `@types/openseadragon` 5.0.2 → 6.0.0. Today a 6.x library is typed with 5.x
  definitions; `dao/OsdViewport.tsx` is the only consumer.
- TypeScript 5.9.3 → 6.0.3, the highest version typescript-eslint supports.

Contract (`api`):

- TypeSpec 1.11.0 → 1.19.0. The committed `aron-openapi-v1.yaml` is the
  check: an empty diff means the upgrade changes nothing. Update the
  "tested ~1.11 line" comment in the root pom.

### 6. Frontend majors

These do not depend on the backend steps.

- **React 18.3 → 19.3**, with `@types/react` and `@types/react-dom` 19. Fluent
  UI v9 accepts React below 20; TanStack Query and react-router support 19.
- **Vite 6 → 8, `@vitejs/plugin-react` 4 → 6, vitest 3 → 5,
  `@testing-library/jest-dom` 7 → 8, as one step**: plugin-react 6 requires
  Vite 8, and jest-dom 8 requires vitest 5. Vite 8 is built on Rolldown, so
  re-check the shell-token plugin in `vite.config.ts` (it fails the build if
  broken) and the Fluent prebundling in `vitest.config.ts`.
- **i18next 24 → 27 with react-i18next 15 → 18.** `translations.test.ts`
  guards the plural handling.
- jsdom 28 → 31.

### 7. Decisions needed before Boot 4

- **A. Elasticsearch 8.19 support.** Boot 4 brings the 9.x Java client, and
  Elastic supports a client only against
  [servers of its own major](https://www.elastic.co/docs/reference/elasticsearch/clients/java).
  `doc/source/admin/install.rst` promises 8.19 until Elastic ends 8.x support
  on 15 July 2027. Either Boot 4 raises the minimum to 9.x (an `upgrade`
  changelog entry, plus `install.rst` and `upgrading.rst`), or Boot 4 waits
  until July 2027, which is long given that 3.5 is already past end of life.
- **B. Liquibase 5 is no longer open source.** It is licensed under
  [FSL-1.1-ALv2](https://www.liquibase.com/blog/liquibase-community-for-the-future-fsl),
  and each release becomes Apache-2.0 only two years after it ships. Boot 4.2
  manages 5.0.5. The options: accept the FSL; pin 4.33.0, the last Apache-2.0
  release, which receives no further fixes; or move to Flyway, which means
  converting `db.changelog.xml` including its H2 variants.
- **C. file-transfer on CXF 4.2** is a prerequisite rather than a decision.
  It is tracked as file-transfer's own issue #2 (release 3.0, Jakarta EE 11,
  Spring Boot 4). Boot 4 cannot ship before it.

### 8. Spring Boot 4.2

Go to 4.2 directly: it is the newest line, with the longest OSS window, and
nothing is gained by passing through 4.0 or 4.1. These are the parts that
affect this codebase:

- **Jackson 3** (`tools.jackson`): about 10 databind imports in `aron-core`.
  The `spring` generator executions (old and new API) and the Java test client
  need `useSpringBoot4` + `useJackson3` (available since openapi-generator
  7.16). Alternatively, stay temporarily on Jackson 2 through Boot 4's Jackson
  2 support.
- **Modular starters**: `spring-boot-starter-web` becomes
  `spring-boot-starter-webmvc`, and Liquibase needs its own starter
  (`liquibase-core` alone no longer auto-configures). Check every
  auto-configuration we rely on: actuator, Elasticsearch, and H2 for dev mode
  and tests.
- **Tests**: `TestRestTemplate` (used by `AbstractTest`) has moved to a module
  of its own, and JUnit goes to 6.
- **Library majors**:
  - Hibernate 7 (JPA 3.2) and Tomcat 11 (Servlet 6.1).
  - Spring Data Elasticsearch 6 with the 9.x client (`ElasticsearchSearchIndex`,
    `EsOldApiSearch`, `cz.aron.indexing`).
  - spring-ws 5 (`TransformAgentClient`).
  - Groovy 5: the citation script; `CitationTest` asserts its output whole.
  - CXF 4.2, including `cxf-codegen-plugin`.
- **Configuration keys**: add `spring-boot-properties-migrator` for the
  migration only, to find renamed keys. A key that deployments set
  (`application.yml.template`) gets a `config` changelog entry.
- **Guards**: run `mvn verify -Pes-it`, because the search layer changes.
  `MonitoringTest` and `OldApiSurfaceTest` must stay green unchanged.

## Blocked

- **TypeScript 7**: typescript-eslint 8.76 supports TypeScript below 6.1.
  This unblocks when typescript-eslint supports 7.
- **ESLint 10** (with `@eslint/js` 10): `eslint-plugin-jsx-a11y` 6.10.2 works
  only with ESLint up to 9, and has had no release since October 2024. It is
  the accessibility lint gate and cannot be dropped. This unblocks with a new
  release of the plugin, or with a maintained fork.

## Not planned

- **The Java target stays 21.** `install.rst` promises "Java 21 or newer";
  the JDK 25 build image already covers newer runtimes, and Boot 4 needs only
  17.
- **Node and npm** follow the build image (root pom comment), not this plan.
