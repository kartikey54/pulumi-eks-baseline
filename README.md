# EKS baseline for PHI-capable workloads, with a CrossGuard policy pack

A small Pulumi (TypeScript) stack that stands up the AWS and Kubernetes baseline a healthcare software team needs before any PHI touches it, and a policy pack that blocks the common mistakes on every `pulumi preview` and `pulumi up`.

## The stack (`index.ts`)

- VPC across 3 AZs, nodes in private subnets only, one NAT gateway per AZ
- VPC flow logs to a KMS-encrypted CloudWatch log group kept for 365 days
- Customer-managed KMS key with rotation on
- EKS with Kubernetes secrets encrypted by that key, all five control-plane log types on, API authentication mode, private endpoint access
- A managed node group with no public IPs

## The policy pack (`policy/`)

| Policy | Blocks |
|---|---|
| `eks-secrets-encrypted` | EKS clusters without KMS envelope encryption for secrets |
| `eks-control-plane-logging` | EKS clusters missing api, audit or authenticator logs |
| `log-groups-retained-and-encrypted` | Log groups without a KMS key or kept under 365 days |
| `kms-rotation` | Customer-managed keys without rotation |
| `no-ssh-from-internet` | Security groups with port 22 open to 0.0.0.0/0 |

All are `mandatory`, so a failing resource stops the update.

## Use it

```bash
npm install && (cd policy && npm install)
pulumi stack init dev
pulumi config set aws:region us-east-1
pulumi preview --policy-pack ./policy
pulumi up --policy-pack ./policy
```

Optional config: `nodeInstanceType` (default `t3.large`), `desiredNodes` (default 2).

This creates billable AWS resources (EKS control plane, NAT gateways, nodes). Run `pulumi destroy` when you are done.

## Notes

- These controls help with HIPAA technical safeguards (encryption at rest, audit logging, access control). They do not make a system compliant on their own: you still need a BAA with AWS, access reviews and the administrative safeguards.
- Both projects type-check with `tsc --noEmit` under `strict`.

MIT licence.
