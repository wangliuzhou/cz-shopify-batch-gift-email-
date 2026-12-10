USE nestwork_app;

CREATE TABLE exported_orders (
  shop_domain VARCHAR(255) NOT NULL,
  shopify_order_id VARCHAR(128) NOT NULL,
  order_name VARCHAR(255) NOT NULL,
  exported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (shop_domain, shopify_order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The MySQL image initially grants this user access to the entire database.
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'nestwork_app'@'%';
GRANT SELECT, INSERT ON nestwork_app.exported_orders TO 'nestwork_app'@'%';
