import axios from 'axios';
import { z } from 'zod';
import { HttpsProxyAgent } from 'https-proxy-agent';
import config from '../config';
import { JsonValue, LaunchDarklyFlag } from '../models/environment.models';

// ── Proxy setup ──────────────────────────────────────────────────────
// Only activated when PROXY_TARGET is configured. Uses LaunchDarkly-specific
// proxy credentials (LAUNCHDARKLY_PROXY_USERNAME / LAUNCHDARKLY_PROXY_PASSWORD)
// with a fallback to the shared config.proxy credentials.
// Set LAUNCHDARKLY_PROXY_DISABLED=true (local .env only) to call LaunchDarkly
// directly while other services keep using PROXY_TARGET.

const proxyAgent: HttpsProxyAgent<string> | null = (() => {
  const target = process.env.LAUNCHDARKLY_PROXY_DISABLED === 'true' ? '' : config.proxy?.target;
  if (!target) return null;

  const username = process.env.LAUNCHDARKLY_PROXY_USERNAME || config.proxy.username || '';
  const password = process.env.LAUNCHDARKLY_PROXY_PASSWORD || config.proxy.password || '';
  const proxyUrl = `http://${username}:${password}@${target}`;
  return new HttpsProxyAgent(proxyUrl);
})();

/** Axios instance for LaunchDarkly API calls. Routes through the corporate proxy when configured. */
const httpClient = axios.create({
  ...(proxyAgent && { httpsAgent: proxyAgent, proxy: false }),
});

const jsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValue), z.record(jsonValue)]),
);

const responseFirstHalfSchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      key: z.string(),
      _value: jsonValue,
    }),
  ),
});

const responseSecondHalfSchema = z.object({
  items: z.array(
    z.object({
      key: z.string(),
      creationDate: z.number(),
      tags: z.array(z.string()).optional().default([]),
      _maintainer: z
        .object({
          _id: z.string(),
          email: z.string().optional(),
          firstName: z.string().optional(),
          lastName: z.string().optional(),
        })
        .optional(),
    }),
  ),
});

export async function getFlags(envName: string, hostname: string) {
  const apiUrl = process.env.LAUNCHDARKLY_URL;
  const token = process.env.LAUNCHDARKLY_API_TOKEN;

  if (!apiUrl || !token) {
    throw new Error('LaunchDarkly API URL or token is not configured');
  }

  const response = await httpClient.post(
    apiUrl!,
    {
      kind: 'environment',
      key: envName,
      hostname,
    },
    {
      headers: {
        Authorization: token,
      },
      timeout: 15000,
    },
  );

  return responseFirstHalfSchema.parse(response.data);
}

export async function getFlagMetadata() {
  const envUrl = process.env.LAUNCHDARKLY_ENV_URL;
  const token = process.env.LAUNCHDARKLY_API_TOKEN;

  if (!envUrl || !token) {
    throw new Error('LaunchDarkly metadata URL or token not configured');
  }

  const allItems: Array<z.infer<typeof responseSecondHalfSchema>['items'][number]> = [];

  const limit = 100;
  let offset = 0;

  while (true) {
    const response = await httpClient.get(envUrl, {
      headers: {
        Authorization: token,
      },
      params: {
        limit,
        offset,
      },
      timeout: 15000,
    });

    const parsed = responseSecondHalfSchema.parse(response.data);

    allItems.push(...parsed.items);

    console.log(
      `Fetched ${parsed.items.length} metadata records (total so far ${allItems.length})`,
    );

    if (parsed.items.length < limit) {
      break;
    }

    offset += limit;
  }

  return {
    items: allItems,
  };
}

export async function getLaunchDarklyFlags(
  envName: string,
  hostname: string,
): Promise<LaunchDarklyFlag[]> {
  const [evaluations, metadata] = await Promise.all([
    getFlags(envName, hostname),
    getFlagMetadata(),
  ]);

  const metadataByKey = new Map(metadata.items.map((item) => [item.key, item]));

  console.log(evaluations.items.length);
  console.log(metadata.items.length);

  return evaluations.items.map((flag) => {
    const details = metadataByKey.get(flag.key);

    return {
      name: flag.name,
      key: flag.key,

      state: typeof flag._value === 'boolean' ? (flag._value ? 'On' : 'Off') : String(flag._value),

      maintainer: details?._maintainer
        ? [details._maintainer.firstName, details._maintainer.lastName].filter(Boolean).join(' ')
        : '',

      createdAt: details?.creationDate ? new Date(details.creationDate).toISOString() : '',

      tags: details?.tags ?? [],
    };
  });
}
