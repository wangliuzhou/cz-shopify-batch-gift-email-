export default function HomePage({sections}) {
  return <s-page heading="nestwork-app" inlineSize="small">
    <s-stack direction="block" gap="base">
      <s-heading>欢迎使用</s-heading>
      <s-query-container>
        <s-grid gridTemplateColumns="@container (inline-size > 560px) 1fr 1fr, 1fr" gap="base">
          {sections.map(({path, label, icon, description}) => (
            <s-clickable key={path} href={path} accessibilityLabel={label}
              background="base" border="base" borderRadius="large" padding="large">
              <s-stack direction="block" gap="base">
                <s-stack direction="inline" justifyContent="space-between" alignItems="center">
                  <s-grid placeItems="center" inlineSize="40px" blockSize="40px" background="subdued" borderRadius="base">
                    <s-icon type={icon} />
                  </s-grid>
                  <s-icon type="arrow-right" size="small" color="subdued" />
                </s-stack>
                <s-stack direction="block" gap="small-200">
                  <s-text type="strong">{label}</s-text>
                  <s-text color="subdued">{description}</s-text>
                </s-stack>
              </s-stack>
            </s-clickable>
          ))}
        </s-grid>
      </s-query-container>
    </s-stack>
  </s-page>;
}
