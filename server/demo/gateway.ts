import { boundedJson, safeGateway, type Discovery } from '../integrations/discovery.js';
import { DiscoveryFailure, demoIndex } from '../integrations/pinecone.js';

interface Connector {
  provider: string;
  gateway_base_url: string;
  provider_account_id: string;
  usage_snippet: string;
  upstream_host: string;
  base_api_url: string;
  provider_info?: {
    auth_method: string;
    auth_custom_header_name: string;
    auth_header_prefix?: string;
    base_api_url: string;
  };
  access_policy?: { allow_all?: boolean; name_prefix?: string; sprite_labels?: string[] };
}

export interface DemoBindings {
  boxGateway: string;
  pineconeGateway: string;
  pineconeHost: string;
  plannerGateway?: string;
}

export function inspectBindings(value: unknown): DemoBindings {
  const connections = (value as { connections?: Connector[] })?.connections;
  const deny = () => {
    throw new DiscoveryFailure('access');
  };
  if (!Array.isArray(connections)) return deny();
  const planner = connections.find((c) => c.provider_account_id === 'countershot-demo-planning');
  if (
    connections.length !== (planner ? 3 : 2) ||
    new Set(connections.map((c) => c.gateway_base_url)).size !== connections.length
  )
    return deny();
  if (
    planner &&
    (planner.provider !== 'custom_api' ||
      !planner.gateway_base_url.includes('/gateway/custom_api/') ||
      planner.upstream_host !== 'cheapkeyai.shop' ||
      planner.base_api_url !== 'https://cheapkeyai.shop' ||
      planner.provider_info?.base_api_url !== planner.base_api_url ||
      planner.provider_info.auth_method !== 'header' ||
      planner.provider_info.auth_header_prefix !== 'Bearer')
  )
    return deny();
  for (const entry of connections) {
    const p = entry.access_policy;
    if (
      !p ||
      p.allow_all ||
      p.name_prefix !== 'countershot-demo' ||
      !Array.isArray(p.sprite_labels) ||
      (entry === planner
        ? [...p.sprite_labels].sort().join(',') !== 'planner:countershot-demo,role:demo' ||
          p.sprite_labels.length !== 2
        : p.sprite_labels.length !== 1 || p.sprite_labels[0] !== 'role:demo') ||
      !safeGateway(entry.gateway_base_url)
    )
      return deny();
  }
  const box = connections.find((c) => c.provider === 'box');
  const index = connections.find((c) => c.provider === 'custom_api' && c !== planner);
  if (
    !box?.gateway_base_url.includes('/gateway/box/') ||
    !index?.gateway_base_url.includes('/gateway/custom_api/') ||
    index.provider_account_id !== 'countershot-demo-sound' ||
    index.provider_info?.auth_method !== 'custom_header' ||
    index.provider_info.auth_custom_header_name !== 'Api-Key' ||
    !/^countershot-demo-windows-[a-z0-9-]+\.(?:[a-z0-9-]+\.)+pinecone\.io$/.test(index.upstream_host) ||
    index.base_api_url !== 'https://' + index.upstream_host ||
    index.provider_info.base_api_url !== index.base_api_url
  )
    return deny();
  return {
    ...(planner ? { plannerGateway: planner.gateway_base_url } : {}),
    boxGateway: box.gateway_base_url,
    pineconeGateway: index.gateway_base_url,
    pineconeHost: index.upstream_host,
  };
}

export async function inventory() {
  const response = await fetch('http://sprite.internal/v1/gateway/list', {
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
  });
  if (!response.ok) throw new DiscoveryFailure('access');
  const data = (await boundedJson(response, 2097152)) as { connections: Connector[] };
  return { entries: data.connections, bindings: inspectBindings(data) };
}

export function demoGateways(settings: DemoBindings) {
  const select =
    (provider: string): Discovery =>
    async () => {
      const { entries, bindings } = await inventory();
      for (const k of ['boxGateway', 'pineconeGateway', 'pineconeHost', 'plannerGateway'] as const)
        if (settings[k] !== bindings[k]) throw new DiscoveryFailure('access');
      const gateway = provider === 'box' ? settings.boxGateway : settings.pineconeGateway;
      return {
        match: 'connected',
        connector: entries.find((e) => e.provider === provider && e.gateway_base_url === gateway)!,
      };
    };
  return {
    index: demoIndex(settings.pineconeGateway, settings.pineconeHost, select('custom_api'), fetch),
    box: select('box'),
  };
}
