import * as pulumi from "@pulumi/pulumi";
import * as aws from "@pulumi/aws";
import * as awsx from "@pulumi/awsx";
import * as eks from "@pulumi/eks";

const config = new pulumi.Config();
const name = pulumi.getStack();
const nodeInstanceType = config.get("nodeInstanceType") ?? "t3.large";
const desiredNodes = config.getNumber("desiredNodes") ?? 2;

const tags = { project: "eks-baseline", stack: name, "data-class": "phi-capable" };

// Customer-managed key for Kubernetes secrets envelope encryption and logs.
const key = new aws.kms.Key(`${name}-eks`, {
    description: `EKS secrets and logs for ${name}`,
    enableKeyRotation: true,
    deletionWindowInDays: 30,
    tags,
});

// Private subnets for nodes, public only for load balancers, one NAT per AZ.
const vpc = new awsx.ec2.Vpc(`${name}-vpc`, {
    cidrBlock: "10.40.0.0/16",
    numberOfAvailabilityZones: 3,
    natGateways: { strategy: awsx.ec2.NatGatewayStrategy.OnePerAz },
    subnetStrategy: awsx.ec2.SubnetAllocationStrategy.Auto,
    tags,
});

// VPC flow logs to an encrypted, retained log group.
const flowLogGroup = new aws.cloudwatch.LogGroup(`${name}-flow`, {
    retentionInDays: 365,
    kmsKeyId: key.arn,
    tags,
});
const flowLogRole = new aws.iam.Role(`${name}-flow`, {
    assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({ Service: "vpc-flow-logs.amazonaws.com" }),
    tags,
});
new aws.iam.RolePolicy(`${name}-flow`, {
    role: flowLogRole.id,
    policy: flowLogGroup.arn.apply(arn => JSON.stringify({
        Version: "2012-10-17",
        Statement: [{
            Effect: "Allow",
            Action: ["logs:CreateLogStream", "logs:PutLogEvents", "logs:DescribeLogStreams"],
            Resource: `${arn}:*`,
        }],
    })),
});
new aws.ec2.FlowLog(`${name}-flow`, {
    vpcId: vpc.vpcId,
    trafficType: "ALL",
    logDestination: flowLogGroup.arn,
    iamRoleArn: flowLogRole.arn,
    tags,
});

// EKS: private nodes, secrets encrypted with KMS, all control-plane log types on.
const cluster = new eks.Cluster(`${name}-eks`, {
    vpcId: vpc.vpcId,
    privateSubnetIds: vpc.privateSubnetIds,
    publicSubnetIds: vpc.publicSubnetIds,
    nodeAssociatePublicIpAddress: false,
    endpointPrivateAccess: true,
    endpointPublicAccess: true,
    encryptionConfigKeyArn: key.arn,
    enabledClusterLogTypes: ["api", "audit", "authenticator", "controllerManager", "scheduler"],
    authenticationMode: eks.AuthenticationMode.Api,
    skipDefaultNodeGroup: true,
    tags,
});

new eks.ManagedNodeGroup(`${name}-ng`, {
    cluster,
    subnetIds: vpc.privateSubnetIds,
    instanceTypes: [nodeInstanceType],
    scalingConfig: { minSize: 1, desiredSize: desiredNodes, maxSize: desiredNodes * 2 },
    diskSize: 50,
    tags,
});

export const vpcId = vpc.vpcId;
export const clusterName = cluster.eksCluster.name;
export const kubeconfig = pulumi.secret(cluster.kubeconfigJson);
