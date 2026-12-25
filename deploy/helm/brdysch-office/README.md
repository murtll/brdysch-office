# Brdysch Office Helm chart

Deploys the Brdysch Office teacher cabinet: Fastify API server and nginx web client.
PostgreSQL is installed separately (for example the shared Bitnami PostgreSQL instance in `brdysch-infra`).

## Install

```bash
helm upgrade --install brdysch-office deploy/helm/brdysch-office \
  --namespace brdysch-office --create-namespace \
  --set ingress.host=office.brdysch.online \
  --set ingress.clusterIssuer=letsencrypt \
  --set database.host=postgresql.postgres.svc.cluster.local \
  --set database.user=brdysch_office \
  --set database.name=brdysch_office \
  --set database.passwordSecret=brdysch-office-db \
  --set database.passwordKey=password
```

The server runs forward-only SQL migrations on boot, so the PostgreSQL role and database must exist beforehand.

## Flux CD integration (`brdysch-infra`)

In `brdysch-infra/apps/brdysch-office/`, point an `OCIRepository` at `oci://ghcr.io/murtll/charts/brdysch-office`
and pass `values.yaml` (database, SMTP, Google OAuth, `ingress.host`) via a `HelmRelease`, mirroring `apps/brdysch/`.
