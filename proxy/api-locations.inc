# Shared API + realtime routes, included by every server block in nginx.conf.
# (.inc, not .conf, so nginx doesn't load it on its own from conf.d.)
#
# /api/...        -> api:5200/...            (web apps call same-origin /api)
# /socket.io/...  -> api:5200/socket.io/...
# /res/api, /res/socket.io: legacy aliases for hubs and staff devices that
# were paired with the old http://<ip>/res/api address.

location ~ ^(/res)?/socket\.io/ {
    set $upstream_socket http://api:5200;
    rewrite ^/res/socket\.io/(.*)$ /socket.io/$1 break;
    proxy_pass $upstream_socket;
    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade           $http_upgrade;
    proxy_set_header Connection        $connection_upgrade;
    proxy_read_timeout 600s;
}

location ~ ^(/res)?/api/ {
    set $upstream_api http://api:5200;
    rewrite ^(?:/res)?/api/(.*)$ /$1 break;
    proxy_pass $upstream_api;
}
