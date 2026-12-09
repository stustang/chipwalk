#!/usr/bin/env node
const { App, Tags } = require('aws-cdk-lib');
const { SiteStack } = require('../lib/site-stack');
const { ApiStack } = require('../lib/api-stack');
const { GithubStack } = require('../lib/github-stack');

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' };
const domainName = app.node.tryGetContext('domainName');
// Account-specific values stay out of the repo: the AWS account comes from your sign-in, and the
// Route 53 zone ID from HOSTED_ZONE_ID (a GitHub repository variable for deploys, or your shell).
const hostedZoneId = process.env.HOSTED_ZONE_ID;
if (!hostedZoneId) throw new Error('Set HOSTED_ZONE_ID to the Route 53 hosted zone ID for ' + domainName);

new SiteStack(app, 'ChipwalkSite', { env, domainName, hostedZoneId, description: 'Chipwalk static site: S3 + CloudFront + ACM + Route 53' });
new ApiStack(app, 'ChipwalkApi', {
  env, domainName, hostedZoneId,
  // Kept out of the repo: set ALERT_EMAIL (GitHub repository variable for deploys, or your shell).
  alertEmail: process.env.ALERT_EMAIL || app.node.tryGetContext('alertEmail'),
  monthlyBudgetUsd: app.node.tryGetContext('monthlyBudgetUsd'),
  description: 'Chipwalk leaderboard API: HTTP API + Lambda + DynamoDB' });
new GithubStack(app, 'ChipwalkGithub', { env, subjectPrefix: app.node.tryGetContext('githubSubjectPrefix'), description: 'Chipwalk GitHub Actions deploy role (OIDC)' });

// Every resource carries project=chipwalk, so costs can be budgeted separately from other projects in the account.
// CloudFront functions are left out: CloudFormation's tag update on them hung for over an hour (2 Nov 2026),
// and they cost next to nothing.
Tags.of(app).add('project', 'chipwalk', { excludeResourceTypes: ['AWS::CloudFront::Function'] });
