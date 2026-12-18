# Dependency upgrades

The working plan for keeping ARON's dependencies current: where they stand
and what to do next.

**How to keep this document:** it describes the present and the next steps,
never the past. When a step is done, delete it here in the same commit, and
update any statement elsewhere in this document that the step changed. Do not
mark steps as done and do not record what was upgraded; Git keeps that. When a
new upgrade becomes worth doing, add it as a step.

Latest versions last checked on **2026-12-18**, on Maven Central and the npm
registry. To refresh them, run `mvn versions:display-dependency-updates
versions:display-plugin-updates` at the root, and `npm outdated` in `aron-ui/`
and `api/`.

## Where we stand

- **Spring Boot 3.5 is past its open-source end of life** (30 June 2026). The
  portal runs its
  [last OSS release, 3.5.16](https://spring.io/blog/2026/06/25/spring-boot-3-5-16-available-now/),
  and fixes to Spring, Tomcat, Hibernate and the rest of the BOM now reach 3.5
  only through commercial support. Moving to Boot 4.2 (step 4) is therefore the
  one upgrade that is not optional. The other steps either prepare for it or
  are cheap enough to do on the way. While Boot 4 is still ahead, a security
  fix in a component whose own line is still maintained (PostgreSQL JDBC,
  Hibernate 6.6, Tomcat 10.1, Jackson 2) is taken by overriding that
  component's version property, the way `commons-lang3.version` is overridden
  in the root pom.
- The frontend is current except for Vite and vitest, which wait for a
  vitest fix (see "Blocked").

## Next steps

Step 1 stays within the current version lines, carries little risk, and also
suits a 2.0.x release branch. Every step a deployment can notice adds its
changelog entry in the same commit (CLAUDE.md, "Documentation").

### 1. Confirm a delivery from Transfagent on CXF 4.1

The portal runs CXF 4.1.10 with file-transfer 2.2. The suite covers the SOAP
endpoints but performs no upload through `/cxf/ft`. Confirm one delivery from
Transfagent to a test deployment: Transfagent's own file-transfer client may be
on an older CXF line, and the SOAP/MTOM traffic between the two lines is what
this checks. Delete this step once a delivery has gone through.

A test that uploads through `/cxf/ft` with file-transfer's own client would
cover this path permanently: the suite's server listens on a real port, and
the client needs nothing beyond ARON's classpath.

### 2. Maven 3.10

The CI images (`docker-images`: `jdk25-nodejs26`, `jdk25-es9`) carry Maven
3.9.16 and the wrapper's `distributionUrl` follows them. 3.9 is still
maintained, so this step has no deadline. 3.10.3 is not a patch bump:

- the test and plugin classpath is ordered breadth-first, which can change
  which version of a dependency wins;
- stricter POM validation turns several warnings into errors;
- the super POM no longer manages plugin versions or carries
  `release-profile`;
- `settings.xml` credentials go only to a repository or mirror whose id
  matches exactly: check the CI settings (`MVN_RELEASE_SETTINGS` and the
  images' `settings-docker.xml`).

Try ARON on 3.10.3 through the wrapper first. `jdk25-nodejs26:latest` is
shared with Elza (`elza-build`, `elza-ai-provider`) and csc, so the image
moves when they build on 3.10 too, or ARON goes first on an image tagged
separately. `jdk25-es9` keeps the same Maven as `jdk25-nodejs26`.

### 3. Decisions needed before Boot 4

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

### 4. Spring Boot 4.2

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
- **Version overrides**: drop the root pom's `commons-lang3.version` (Boot 4.2
  manages 3.21.0, which is fixed) and any other override taken while on 3.5.
- **Configuration keys**: add `spring-boot-properties-migrator` for the
  migration only, to find renamed keys. A key that deployments set
  (`application.yml.template`) gets a `config` changelog entry.
- **Guards**: run `mvn verify -Pes-it`, because the search layer changes.
  `MonitoringTest` and `OldApiSurfaceTest` must stay green unchanged.

## Blocked

- **Vite 6 → 8, `@vitejs/plugin-react` 4 → 6, vitest 3 → 5,
  `@testing-library/jest-dom` 7 → 8**, which move together: plugin-react 6
  requires Vite 8, jest-dom 8 requires vitest 5, and vitest 3 does not support
  Vite 8. vitest 4 and 5 fail every suite on Windows when started from a
  directory with a lowercase drive letter (VS Code's terminal, Git Bash):
  they load their runtime twice
  ([vitest #11872](https://github.com/vitest-dev/vitest/issues/11872)), and
  `mvn test` runs the UI suite. This unblocks with the fix. Then: pin
  `build.target` to Vite 6's default (`es2020`, `edge88`, `firefox78`,
  `chrome87`, `safari14`), because later lines default to newer browsers and
  which readers the portal leaves behind is a decision of its own; rename
  `deps.optimizer.web` to `deps.optimizer.client` in `vitest.config.ts`
  (vitest 4); re-check the shell-token plugin in `vite.config.ts`, which
  fails the build if broken.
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
