// Lets GitHub Actions deploy from the main branch of the repo without stored AWS keys.
// GitHub's OIDC token is exchanged for a short-lived role that may only assume the
// CDK bootstrap roles, which do the actual deploying.
const { Stack, Duration, CfnOutput } = require('aws-cdk-lib');
const iam = require('aws-cdk-lib/aws-iam');

class GithubStack extends Stack {
  constructor(scope, id, props) {
    super(scope, id, props);
    const provider = new iam.OpenIdConnectProvider(this, 'GithubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });
    const role = new iam.Role(this, 'DeployRole', {
      roleName: 'chipwalk-github-deploy',
      description: 'GitHub Actions deploys for stustang/chipwalk (main branch only)',
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          // GitHub's immutable subject format (owner and repo IDs), so a renamed or recreated repo can't reuse the role.
          'token.actions.githubusercontent.com:sub': `${props.subjectPrefix}:ref:refs/heads/main`,
        },
      }),
    });
    role.addToPolicy(new iam.PolicyStatement({
      actions: ['sts:AssumeRole'],
      resources: [`arn:aws:iam::${this.account}:role/cdk-hnb659fds-*-${this.account}-${this.region}`],
    }));
    new CfnOutput(this, 'DeployRoleArn', { value: role.roleArn });
  }
}

module.exports = { GithubStack };
