import {useLocation} from 'preact-iso';

export default function PageTabs({tabs, selected}) {
  const {route} = useLocation();
  return <s-section>
    <s-stack direction="inline" gap="small">
      {tabs.map(tab => <s-button key={tab.url}
        variant={tab.url === selected ? 'primary' : 'secondary'}
        accessibilityLabel={tab.url === selected ? tab.label + '，当前页签' : tab.label}
        onClick={() => {if (tab.url !== selected) route(tab.url);}}>
        {tab.label}
      </s-button>)}
    </s-stack>
  </s-section>;
}
