// Leaderboard and likes API for api.chipwalk.com: HTTP API -> Lambda (replays and verifies runs) -> DynamoDB.
const path = require('path');
const { Stack, Duration, RemovalPolicy, CfnOutput } = require('aws-cdk-lib');
const dynamodb = require('aws-cdk-lib/aws-dynamodb');
const lambda = require('aws-cdk-lib/aws-lambda');
const { NodejsFunction, OutputFormat } = require('aws-cdk-lib/aws-lambda-nodejs');
const logs = require('aws-cdk-lib/aws-logs');
const apigw = require('aws-cdk-lib/aws-apigatewayv2');
const { HttpLambdaIntegration } = require('aws-cdk-lib/aws-apigatewayv2-integrations');
const acm = require('aws-cdk-lib/aws-certificatemanager');
const route53 = require('aws-cdk-lib/aws-route53');
const targets = require('aws-cdk-lib/aws-route53-targets');
const cloudwatch = require('aws-cdk-lib/aws-cloudwatch');
const cwActions = require('aws-cdk-lib/aws-cloudwatch-actions');
const sns = require('aws-cdk-lib/aws-sns');
const subs = require('aws-cdk-lib/aws-sns-subscriptions');
const budgets = require('aws-cdk-lib/aws-budgets');

const REPO_ROOT = path.join(__dirname, '..', '..');

class ApiStack extends Stack {
  constructor(scope, id, props) {
    super(scope, id, props);
    const domain = props.domainName;
    const apiDomain = `api.${domain}`;
    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', { hostedZoneId: props.hostedZoneId, zoneName: domain });

    const table = new dynamodb.TableV2(this, 'Scores', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      billing: dynamodb.Billing.onDemand(),
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      timeToLiveAttribute: 'expiresAt', // daily like-rate counters clean themselves up
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const fn = new NodejsFunction(this, 'ScoresFunction', {
      entry: path.join(REPO_ROOT, 'api', 'src', 'lambda.js'),
      handler: 'handler',
      projectRoot: REPO_ROOT,
      depsLockFilePath: path.join(REPO_ROOT, 'package-lock.json'),
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: { TABLE_NAME: table.tableName },
      bundling: { minify: true, target: 'node22', format: OutputFormat.CJS, externalModules: ['@aws-sdk/*'] },
      logGroup: new logs.LogGroup(this, 'ScoresLogs', { retention: logs.RetentionDays.ONE_MONTH, removalPolicy: RemovalPolicy.DESTROY }),
    });
    table.grantReadWriteData(fn);

    const certificate = new acm.Certificate(this, 'ApiCertificate', {
      domainName: apiDomain,
      validation: acm.CertificateValidation.fromDns(zone),
    });
    const domainName = new apigw.DomainName(this, 'ApiDomain', { domainName: apiDomain, certificate });

    const api = new apigw.HttpApi(this, 'HttpApi', {
      apiName: 'chipwalk-scores',
      // Only the live site may call the API from a browser.
      corsPreflight: {
        allowOrigins: [`https://${domain}`, `https://www.${domain}`],
        allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST],
        allowHeaders: ['content-type'],
        maxAge: Duration.hours(1),
      },
      defaultDomainMapping: { domainName },
      disableExecuteApiEndpoint: true,
    });
    const integration = new HttpLambdaIntegration('ScoresIntegration', fn);
    api.addRoutes({ path: '/scores', methods: [apigw.HttpMethod.GET, apigw.HttpMethod.POST], integration });
    api.addRoutes({ path: '/likes', methods: [apigw.HttpMethod.GET, apigw.HttpMethod.POST], integration });

    // Rate limit for the whole API: plenty for players, a ceiling for scripts.
    api.defaultStage.node.defaultChild.defaultRouteSettings = { throttlingRateLimit: 20, throttlingBurstLimit: 40 };

    const target = route53.RecordTarget.fromAlias(new targets.ApiGatewayv2DomainProperties(domainName.regionalDomainName, domainName.regionalHostedZoneId));
    new route53.ARecord(this, 'ApiA', { zone, recordName: apiDomain, target });
    new route53.AaaaRecord(this, 'ApiAaaa', { zone, recordName: apiDomain, target });

    // Alerts by email: API errors, and a monthly budget for resources tagged project=chipwalk.
    // Skipped until an address is set as `alertEmail` in cdk.json.
    if (props.alertEmail) {
      const topic = new sns.Topic(this, 'Alerts', { displayName: 'Chipwalk alerts' });
      topic.addSubscription(new subs.EmailSubscription(props.alertEmail));
      const notify = new cwActions.SnsAction(topic);
      const alarm = (id, metric, description) => {
        const a = new cloudwatch.Alarm(this, id, {
          metric, threshold: 1, evaluationPeriods: 1, alarmDescription: description,
          comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
          treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        });
        a.addAlarmAction(notify);
        a.addOkAction(notify);
      };
      alarm('FunctionErrors', fn.metricErrors({ period: Duration.minutes(5), statistic: 'Sum' }),
        'The Chipwalk score function threw errors in the last 5 minutes.');
      alarm('Api5xx', api.metricServerError({ period: Duration.minutes(5), statistic: 'Sum' }),
        'api.chipwalk.com returned server errors in the last 5 minutes.');
      new budgets.CfnBudget(this, 'MonthlyBudget', {
        budget: {
          budgetName: 'chipwalk-monthly',
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: props.monthlyBudgetUsd || 10, unit: 'USD' },
          costFilters: { TagKeyValue: ['user:project$chipwalk'] },
        },
        notificationsWithSubscribers: [
          { notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold: 80, thresholdType: 'PERCENTAGE' },
            subscribers: [{ subscriptionType: 'EMAIL', address: props.alertEmail }] },
          { notification: { notificationType: 'FORECASTED', comparisonOperator: 'GREATER_THAN', threshold: 100, thresholdType: 'PERCENTAGE' },
            subscribers: [{ subscriptionType: 'EMAIL', address: props.alertEmail }] },
        ],
      });
    }

    new CfnOutput(this, 'ApiUrl', { value: `https://${apiDomain}` });
    new CfnOutput(this, 'TableName', { value: table.tableName });
  }
}

module.exports = { ApiStack };
