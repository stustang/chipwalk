// AWS Lambda entry point (API Gateway HTTP API, payload v2) with DynamoDB storage.
// CORS is handled by API Gateway, so responses carry only JSON headers.
const { handle } = require('./scores');

function dynamoStore(tableName) {
  // Loaded lazily: the Lambda runtime provides the AWS SDK, tests never need it.
  const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, GetCommand, PutCommand } = require('@aws-sdk/lib-dynamodb');
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const pk = (w, hash) => `board#${w}#${hash}`;
  return {
    async getBoard(w, hash) {
      const { Item } = await db.send(new GetCommand({ TableName: tableName, Key: { pk: pk(w, hash) }, ConsistentRead: true }));
      return Item ? { entries: Item.entries, version: Item.version } : { entries: [], version: 0 };
    },
    async putBoard(w, hash, entries, version) {
      try {
        await db.send(new PutCommand({
          TableName: tableName,
          Item: { pk: pk(w, hash), entries, version: version + 1, updatedAt: new Date().toISOString() },
          ConditionExpression: version === 0 ? 'attribute_not_exists(pk)' : 'version = :v',
          ExpressionAttributeValues: version === 0 ? undefined : { ':v': version },
        }));
        return true;
      } catch (e) {
        if (e.name === 'ConditionalCheckFailedException') return false;
        throw e;
      }
    },
  };
}

function makeHandler(getStore) {
  return async (event) => {
    const body = event.body && event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
    const req = {
      method: event.requestContext.http.method,
      path: event.rawPath,
      query: event.queryStringParameters || {},
      body: body || null,
    };
    let res;
    try {
      res = await handle(req, getStore());
    } catch (e) {
      console.error(e);
      res = { status: 500, body: { error: 'Something went wrong saving scores. Try again later.' } };
    }
    return { statusCode: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(res.body) };
  };
}

let store;
exports.handler = makeHandler(() => (store = store || dynamoStore(process.env.TABLE_NAME)));
exports.makeHandler = makeHandler;
