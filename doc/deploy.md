# 部署

## 1. 部署数据库

``` bash
docker run -d \
  --name BGC_db \
  -e POSTGRES_USER=${username} \
  -e POSTGRES_PASSWORD=${password} \
  -e PGDATA=/var/lib/postgresql/data/pgdata \
  -v ${db_datapath}:/var/lib/postgresql/data \
  -p 5435:5432 \
  postgres:15
```

``` sql 
CREATE USER readonly_bgdao WITH PASSWORD 'your_password';
GRANT pg_read_all_data TO readonly_bgdao;
```


``` sql
CREATE USER readonly_aitk WITH PASSWORD '';
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly_aitk;


REVOKE SELECT ON TABLE public.config FROM readonly_aitk;

```


## 1.1 KTB keeper 钱包口径

**归集钱包私钥不上服务器。** 归集钱包按冷钱包/线下钱包处理，只负责接收节点认购 USDT 和合约卖税 KTB。

卖税变现始终使用 `TAX_KEEPER_PRIVATE_KEY` 对应地址自己的 KTB 余额；如果没有配置 `TAX_KEEPER_PRIVATE_KEY`，才回退使用 `KEEPER_PRIVATE_KEY`。运维口径固定为：

1. 税 KTB 先进入归集钱包；
2. 需要变现时，用归集钱包离线签名/线下操作，把税 KTB 转入独立的 tax keeper hot wallet；
3. 后台只持有 tax keeper hot key，执行 QuickSwap 变现和分发；
4. tax keeper 必须在 KTB 合约 `isFeeExempt` 中，否则卖出税币会再次扣税，后台会拒绝执行；
5. 如果后台发现 tax keeper 地址等于归集钱包地址，说明归集钱包私钥可能被错误配置上服务器，执行会直接拒绝；
6. `KEEPER_PRIVATE_KEY` 可单独作为 `burner` 只放少量 POL gas；如需进一步隔离，可为 burn 和 tax conversion 配置不同 hot key。

后台状态同时展示归集钱包和 tax keeper 余额，`taxConversionReady` 只按 tax keeper 实际可卖余额判断，不再把归集钱包余额误认为可执行余额。

其他控制：

- `TAX_SWAP_SLIPPAGE_BPS` 控制卖税 swap 滑点保护，默认 100（1%）；
- `REWARD_FUNDING_MIN_KTB/USDT` 监控提现钱包，`REWARD_POOL_MIN_KTB/USDT` 监控质押合约 `rewardPool`，0 表示只展示不预警。

## 2. 部署应用

``` bash
cd <project-path>

git checkout tags/<tag-name> -b <branch-name>

npm run install

npm run build

cp ./scripts/startup.sh ../startup.sh

cd ..

./startup.sh
```

启动 nginx
``` bash
$ sudo systemctl start nginx
```

## 3.升级

### 3.1 数据库升级

检查未执行过的 migration 然后执行

``` bash 
npx prisma migrate deploy
```

### 3.2 应用升级

## 4. https 证书
``` bash
root@iZ6wef01ts10rfgvcyd479Z:~/projects# certbot
Saving debug log to /var/log/letsencrypt/letsencrypt.log

Which names would you like to activate HTTPS for?
- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
1: dapp.ai
- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
Select the appropriate numbers separated by commas and/or spaces, or leave input
blank to select all options shown (Enter 'c' to cancel): 1
Certificate not yet due for renewal

You have an existing certificate that has exactly the same domains or certificate name you requested and isn't close to expiry.
(ref: /etc/letsencrypt/renewal/dapp.ai.conf)

What would you like to do?
```

## 5. db backup
### alicloud 镜像备份
### db 文件夹备份
### pg_dump pg_restore

## 6. usdt 闪兑销毁

由usdt闪兑token的交易不立即销毁，而是将待销毁的token转入销毁账户，手动提现统一销毁。销毁账户必须在BGC平台注册

## ng config
``` bash
server {
    listen 80;
    server_name twinx.life www.twinx.life;  # Support both domains

    # Logging configuration
    access_log /var/log/nginx/twinx.access.log;
    error_log /var/log/nginx/twinx.error.log;

    # Proxy headers
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_cache_bypass $http_upgrade;

    # Main location block
    location / {
        proxy_pass http://localhost:3000;  # Forward to your Next.js app running on port 3002
    }
}
```
``` bash
sudo ln -s /etc/nginx/sites-available/twinx.life /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

```






