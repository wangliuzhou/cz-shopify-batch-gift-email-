import {useRef, useState} from 'preact/hooks';
import {generateOrderExcel} from '../orderExcel';

export default function OrderExportPage({active}) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState('');

  async function generate() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFile(null);
    setMessage('');
    try {
      const result = await generateOrderExcel(shopify);
      setFile(result);
      if (!result) setMessage('当前店铺没有可导出的订单。');
    } catch (error) {
      setMessage(`生成失败：${error instanceof Error ? error.message : '请稍后重试'}`);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  if (!active) return null;
  return <s-page heading="订单导出" inlineSize="small">
    <s-section heading="订单明细">
      <s-paragraph>每件订单商品占一行，包含订单号、SKU、商品名称、数量和 Shopify 订单 ID。</s-paragraph>
      <s-button variant="primary" loading={busy} disabled={busy} onClick={generate}>生成订单 Excel</s-button>
      {message && <s-paragraph>{message}</s-paragraph>}
    </s-section>
    {file && <s-section heading="下载文件">
      <s-paragraph>已生成 {file.orderCount} 笔订单，共 {file.rowCount} 行明细。</s-paragraph>
      <s-link href={file.href} download={file.filename}>下载 Excel</s-link>
    </s-section>}
  </s-page>;
}
