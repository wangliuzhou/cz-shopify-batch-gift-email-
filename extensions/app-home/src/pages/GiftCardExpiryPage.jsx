import {useRef, useState} from 'preact/hooks';
import {errorMessage} from '../errorMessage.js';
import {expiryInOneYear} from './giftCardExpiry.js';

const SHOP_QUERY = `query ExpiryShop { shop { name myshopifyDomain ianaTimezone } }`;
const CARDS_QUERY = `query EnabledGiftCards($after: String) {
  giftCards(first: 100, after: $after, query: "status:enabled") {
    nodes { id enabled lastCharacters expiresOn }
    pageInfo { hasNextPage endCursor }
  }
}`;
const CARD_QUERY = `query GiftCardBeforeUpdate($id: ID!) {
  giftCard(id: $id) { id enabled expiresOn }
}`;
const UPDATE_CARD = `mutation UpdateGiftCardExpiry($id: ID!, $input: GiftCardUpdateInput!) {
  giftCardUpdate(id: $id, input: $input) {
    giftCard { id expiresOn }
    userErrors { field message }
  }
}`;

async function call(query, variables = {}) {
  const result = await shopify.query(query, {variables, version: '2026-10'});
  if (result.errors?.length) throw new Error(result.errors.map(error => error.message).join('；'));
  if (!result.data) throw new Error('Shopify 没有返回数据');
  return result.data;
}

export default function GiftCardExpiryPage({active}) {
  const [shop, setShop] = useState(null);
  const [targetDate, setTargetDate] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const locked = useRef(false);

  async function loadCards() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true); setReady(false); setRows([]); setShop(null); setTargetDate(''); setMessage('');
    try {
      const shopData = await call(SHOP_QUERY);
      if (!shopData.shop?.ianaTimezone || !shopData.shop?.myshopifyDomain) throw new Error('无法读取店铺或时区');
      const currentShop = shopData.shop;
      const next = [];
      const seen = new Set();
      let after = null;
      let hasNextPage = true;
      while (hasNextPage) {
        const data = await call(CARDS_QUERY, {after});
        const connection = data.giftCards;
        if (!connection?.pageInfo || typeof connection.pageInfo.hasNextPage !== 'boolean' || !Array.isArray(connection.nodes)) throw new Error('礼品卡列表不完整');
        for (const card of connection.nodes) {
          if (!card.id || typeof card.enabled !== 'boolean' || !Object.prototype.hasOwnProperty.call(card, 'expiresOn')) throw new Error('礼品卡信息不完整');
          if (card.enabled && !seen.has(card.id)) {
            seen.add(card.id);
            next.push({...card, status: '待更新'});
          }
        }
        hasNextPage = connection.pageInfo.hasNextPage;
        const cursor = connection.pageInfo.endCursor;
        if (hasNextPage && (!cursor || cursor === after)) throw new Error('无法继续读取礼品卡列表');
        after = cursor;
        setRows([...next]);
      }
      setShop(currentShop);
      setTargetDate(expiryInOneYear(currentShop.ianaTimezone));
      setReady(true);
      setMessage(`已读取 ${next.length} 张激活的礼品卡。`);
    } catch (error) {
      setRows([]);
      setMessage(`读取失败：${errorMessage(error)}`);
    } finally {
      locked.current = false; setBusy(false);
    }
  }

  async function updateCards() {
    if (locked.current || !ready || !shop) return;
    if (expiryInOneYear(shop.ianaTimezone) !== targetDate) {
      setReady(false);
      setMessage('店铺日期已变化，请重新读取礼品卡。');
      return;
    }
    locked.current = true;
    setBusy(true); setReady(false); setMessage('');
    const next = rows.map(row => ({...row}));
    const update = () => setRows(next.map(row => ({...row})));
    try {
      for (const row of next) {
        row.status = '正在检查'; update();
        const data = await call(CARD_QUERY, {id: row.id});
        if (!Object.prototype.hasOwnProperty.call(data, 'giftCard')) throw new Error('礼品卡查询结果不完整');
        const current = data.giftCard;
        if (current === null) {
          row.status = '已停用或不存在，跳过'; update();
          continue;
        }
        if (typeof current.enabled !== 'boolean' || !Object.prototype.hasOwnProperty.call(current, 'expiresOn')) throw new Error('礼品卡状态不完整');
        if (!current.enabled) {
          row.status = '已停用或不存在，跳过'; update();
          continue;
        }
        if (current.expiresOn !== row.expiresOn) {
          row.status = '有效期已变化，跳过'; update();
          continue;
        }
        if (current.expiresOn === targetDate) {
          row.status = '已是目标日期'; update();
          continue;
        }
        row.status = '正在更新'; update();
        const result = (await call(UPDATE_CARD, {id: row.id, input: {expiresOn: targetDate}})).giftCardUpdate;
        if (result?.userErrors?.length) {
          row.status = `更新被拒绝：${result.userErrors.map(error => error.message).join('；')}`;
          update();
          continue;
        }
        if (result?.giftCard?.id !== row.id || result.giftCard.expiresOn !== targetDate) {
          throw new Error('更新结果不确定，请在 Shopify 后台核查');
        }
        row.status = '更新成功'; update();
      }
      setMessage('处理完成，请查看各礼品卡的状态。');
    } catch (error) {
      const current = next.find(row => row.status === '正在检查' || row.status === '正在更新');
      if (current) current.status = `处理结果待核查：${errorMessage(error)}`;
      update();
      setMessage('处理已停止，请核查当前礼品卡和剩余记录，再重新读取。');
    } finally {
      locked.current = false; setBusy(false);
    }
  }

  if (!active) return null;
  const shortened = rows.filter(row => !row.expiresOn || row.expiresOn > targetDate).length;
  return <s-page heading="礼品卡有效期">
    <s-section heading="将目标礼品卡有效期设置为一年后到期">
      <s-paragraph>先读取已激活的礼品卡，核对清单后可将到期日统一调整为店铺当天起一年。</s-paragraph>
      <s-button variant="primary" disabled={busy} onClick={loadCards}>{busy && !shop ? '正在读取…' : '读取激活的礼品卡'}</s-button>
      {message && <s-paragraph>{message}</s-paragraph>}
    </s-section>
    {shop && targetDate && <s-section heading="待处理礼品卡">
      <s-paragraph>店铺 {shop.name}（{shop.myshopifyDomain}），时区 {shop.ianaTimezone}。</s-paragraph>
      <s-paragraph>共 {rows.length} 张，目标有效期 {targetDate}。其中 {shortened} 张当前有效期晚于目标日期或无期限。</s-paragraph>
      <s-button variant="primary" disabled={busy || !ready || !rows.length} onClick={updateCards}>更新有效期</s-button>
      <s-table>
        <s-table-header-row><s-table-header listSlot="primary">卡号后四位</s-table-header><s-table-header>原有效期</s-table-header><s-table-header>状态</s-table-header></s-table-header-row>
        <s-table-body>{rows.map(row => <s-table-row key={row.id}>
          <s-table-cell>{row.lastCharacters}</s-table-cell><s-table-cell>{row.expiresOn || '无期限'}</s-table-cell><s-table-cell>{row.status}</s-table-cell>
        </s-table-row>)}</s-table-body>
      </s-table>
    </s-section>}
  </s-page>;
}
