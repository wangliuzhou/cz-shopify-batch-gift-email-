import type {Api} from '@shopify/ui-extensions/admin.app.home.render';
import {v5 as uuidForName} from 'uuid';
import catalog from './kingdee-materials.json' with {type: 'json'};
import {cursor, request} from './readOrders.ts';

type QueryApi = Pick<Api, 'query'>;
export interface Material {code: string; name: string}
export interface Mapping extends Material {sku: string; id?: string}
type Entry = {id: string; values: {sku: string; material_code: string; material_name: string}};
type MutationResult = {metaobject: Entry | null; userErrors: {message: string}[]};
type MappingPage = {
  currentAppInstallation: {id: string; migration: {value: string} | null};
  metaobjects: {nodes: Entry[]; pageInfo: {hasNextPage: boolean; endCursor: string | null}};
};

const type = '$app:material_mapping';
const listQuery = `query MaterialMappings($after: String) {
  currentAppInstallation {
    id
    migration: metafield(namespace: "kingdee_migration", key: "material_catalog_v1") { value }
  }
  metaobjects(type: "$app:material_mapping", first: 100, after: $after) {
    nodes { id values }
    pageInfo { hasNextPage endCursor }
  }
}`;
const createMutation = `mutation CreateMaterialMapping($input: MetaobjectCreateInput!) {
  result: metaobjectCreate(metaobject: $input) { metaobject { id values } userErrors { message } }
}`;
const updateMutation = `mutation UpdateMaterialMapping($id: ID!, $input: MetaobjectUpdateInput!) {
  result: metaobjectUpdate(id: $id, metaobject: $input) { metaobject { id values } userErrors { message } }
}`;
const finishImport = `mutation FinishMaterialImport($input: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $input) { userErrors { message } }
}`;

function fromEntry({id, values}: Entry): Mapping {
  const sku = values.sku?.trim();
  const code = values.material_code?.trim();
  const name = values.material_name?.trim();
  if (!sku || !code || !name) throw new Error('店铺中的物料映射缺少 SKU、编码或名称，请在 Shopify 元对象中补全。');
  return {id, sku, code, name};
}

export async function loadMaterialMappings(api: QueryApi) {
  const materials = new Map<string, Mapping>();
  let installation: MappingPage['currentAppInstallation'];
  let after: string | null = null;
  do {
    const page = await request<MappingPage>(api, listQuery, {after});
    installation = page.currentAppInstallation;
    for (const entry of page.metaobjects.nodes) {
      const mapping = fromEntry(entry);
      if (materials.has(mapping.sku)) throw new Error('元对象中存在重复 SKU，请在 Shopify 后台核对：' + mapping.sku);
      materials.set(mapping.sku, mapping);
    }
    after = cursor(page.metaobjects, after);
  } while (after);

  const imported = installation.migration?.value === 'true';
  if (!imported) {
    for (const [sku, material] of Object.entries(catalog)) {
      if (!materials.has(sku)) materials.set(sku, {sku, ...material});
    }
  }
  return {materials, installationId: installation.id, imported};
}

export async function saveMaterialMapping(api: QueryApi, mapping: Mapping) {
  const sku = mapping.sku.trim();
  const values = {sku, material_code: mapping.code.trim(), material_name: mapping.name.trim()};
  if (!sku || !values.material_code || !values.material_name) throw new Error('请填写 SKU、物料编码和物料名称。');
  // Create-only handles prevent a concurrent import or new entry from replacing an operator's edits.
  const variables = mapping.id
    ? {id: mapping.id, input: {values}}
    : {input: {type, handle: uuidForName(sku, uuidForName.URL), values}};
  const {result} = await request<{result: MutationResult}>(api, mapping.id ? updateMutation : createMutation, variables);
  if (result.userErrors.length) throw new Error(sku + '：' + result.userErrors.map(e => e.message).join('；'));
  if (!result.metaobject) throw new Error('Shopify 未返回保存结果，请刷新列表核对。');
  return fromEntry(result.metaobject);
}

export async function importExistingMappings(api: QueryApi, progress: (done: number, total: number) => void) {
  const {materials, installationId, imported} = await loadMaterialMappings(api);
  if (imported) return;
  const pending = [...materials.values()].filter(row => !row.id);
  progress(0, pending.length);
  for (const [i, mapping] of pending.entries()) {
    await saveMaterialMapping(api, mapping);
    progress(i + 1, pending.length);
  }
  const {metafieldsSet} = await request<{metafieldsSet: {userErrors: {message: string}[]}}>(api, finishImport, {
    input: [{ownerId: installationId, namespace: 'kingdee_migration', key: 'material_catalog_v1', type: 'boolean', value: 'true'}],
  });
  if (metafieldsSet.userErrors.length) throw new Error(metafieldsSet.userErrors.map(e => e.message).join('；'));
}
