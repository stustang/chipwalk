#!/usr/bin/env node
const { App, Tags } = require('aws-cdk-lib');
const { SiteStack } = require('../lib/site-stack');
const { ApiStack } = require('../lib/api-stack');
const { GithubStack } = require('../lib/github-stack');

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' };
const domainName = app.node.tryGetContext('domainName');

new SiteStack(app, 'ChipwalkSite', { env, domainName, description: 'Chipwalk static site: S3 + CloudFront + ACM + Route 53' });
new ApiStack(app, 'ChipwalkApi', {
  env, domainName,
  alertEmail: app.node.tryGetContext('alertEmail'),
  monthlyBudgetUsd: app.node.tryGetContext('monthlyBudgetUsd'),
  description: 'Chipwalk leaderboard API: HTTP API + Lambda + DynamoDB' });
new GithubStack(app, 'ChipwalkGithub', { env, subjectPrefix: app.node.tryGetContext('githubSubjectPrefix'), description: 'Chipwalk GitHub Actions deploy role (OIDC)' });

// Every resource carries project=chipwalk, so costs can be budgeted separately from other projects in the account.
Tags.of(app).add('project', 'chipwalk');
