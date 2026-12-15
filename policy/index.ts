import * as aws from "@pulumi/aws";
import { PolicyPack, validateResourceOfType } from "@pulumi/policy";

const requiredLogTypes = ["api", "audit", "authenticator"];

new PolicyPack("phi-baseline", {
    policies: [
        {
            name: "eks-secrets-encrypted",
            description: "EKS clusters must encrypt Kubernetes secrets with a KMS key.",
            enforcementLevel: "mandatory",
            validateResource: validateResourceOfType(aws.eks.Cluster, (c, _args, report) => {
                const hasSecrets = (c.encryptionConfig?.resources ?? []).includes("secrets");
                if (!c.encryptionConfig?.provider?.keyArn || !hasSecrets) {
                    report("Set encryptionConfig with a KMS key for the 'secrets' resource.");
                }
            }),
        },
        {
            name: "eks-control-plane-logging",
            description: "EKS clusters must ship api, audit and authenticator logs.",
            enforcementLevel: "mandatory",
            validateResource: validateResourceOfType(aws.eks.Cluster, (c, _args, report) => {
                const enabled = c.enabledClusterLogTypes ?? [];
                const missing = requiredLogTypes.filter(t => !enabled.includes(t));
                if (missing.length > 0) {
                    report(`Enable control-plane log types: ${missing.join(", ")}.`);
                }
            }),
        },
        {
            name: "log-groups-retained-and-encrypted",
            description: "CloudWatch log groups need a KMS key and at least 365 days of retention.",
            enforcementLevel: "mandatory",
            validateResource: validateResourceOfType(aws.cloudwatch.LogGroup, (lg, _args, report) => {
                if (!lg.kmsKeyId) {
                    report("Encrypt the log group with a KMS key.");
                }
                if (lg.retentionInDays === undefined || (lg.retentionInDays !== 0 && lg.retentionInDays < 365)) {
                    report("Keep logs for at least 365 days.");
                }
            }),
        },
        {
            name: "kms-rotation",
            description: "Customer-managed KMS keys must rotate.",
            enforcementLevel: "mandatory",
            validateResource: validateResourceOfType(aws.kms.Key, (k, _args, report) => {
                if (!k.enableKeyRotation) {
                    report("Set enableKeyRotation: true.");
                }
            }),
        },
        {
            name: "no-ssh-from-internet",
            description: "Security groups must not open port 22 to 0.0.0.0/0.",
            enforcementLevel: "mandatory",
            validateResource: validateResourceOfType(aws.ec2.SecurityGroup, (sg, _args, report) => {
                for (const rule of sg.ingress ?? []) {
                    const open = (rule.cidrBlocks ?? []).includes("0.0.0.0/0");
                    const coversSsh = rule.fromPort <= 22 && rule.toPort >= 22;
                    if (open && coversSsh) {
                        report("Port 22 is open to the internet.");
                    }
                }
            }),
        },
    ],
});
