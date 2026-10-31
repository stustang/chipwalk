#!/usr/bin/env node
const { App } = require('aws-cdk-lib');
const { SiteStack } = require('../lib/site-stack');

const app = new App();
new SiteStack(app, 'ChipwalkSite', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' },
  domainName: app.node.tryGetContext('domainName'),
  description: 'Chipwalk static site: S3 + CloudFront + ACM + Route 53',
});
