<?php
/**
 * Premium Pro Contractors · envio reserva do formulário do site (MediaGrowth · Frank · 2026-11-26)
 *
 * Só é chamado pelo js/main.js quando o webhook principal do n8n (premium-pro-site-lead) falha, dá erro ou passa de 8 s.
 * Ordem: 1) tenta o n8n de novo pelo servidor; 2) se o n8n continuar fora: cria o lead direto no GHL com os MESMOS
 * campos, etiquetas, nota e card do fluxo do n8n (+ etiqueta envio-reserva) e avisa a equipe por e-mail; 3) sempre grava
 * o lead num registro (o lead nunca se perde). Sem duplicar: contato por upsert e card só se não houver um aberto.
 * Nenhum segredo neste arquivo (o repositório é público): token do GHL só no config fora do git
 * (../premium-lead-config.php fora da pasta pública ou api/_privado/config.php, bloqueado pelo .htaccess).
 */

declare(strict_types=1);

$TESTE = getenv('PP_RESERVA_TESTE') === '1';   // teste local: aponta n8n/GHL pra um servidor simulado, não manda e-mail

define('N8N_URL', $TESTE && getenv('PP_N8N_URL') ? (string)getenv('PP_N8N_URL') : 'https://mediagrowth-n8n.63kuy3.easypanel.host/webhook/premium-pro-site-lead');
define('GHL_API', $TESTE && getenv('PP_GHL_API') ? (string)getenv('PP_GHL_API') : 'https://services.leadconnectorhq.com');
const GHL_LOCATION = 'wqNGjx1PJEHS8cGqdxGJ';
const GHL_PIPELINE = '10h42yQMrlgO25dYHBXZ';
const GHL_STAGE    = '3d936a7b-eb1c-4de8-82e9-140efc4f57da';
const EMAILS       = ['contact@premiumprocontractors.com'];
const TAG_RESERVA  = 'envio-reserva';
const MAX_BODY     = 20000;
const RATE_MAX     = 6;      // envios por IP
const RATE_JANELA  = 600;    // em 10 min
// etapas da pipeline que contam como "em atendimento" (mesma lista do n8n)
const ATEND = ['1e90b2ab-310d-4a65-8d64-8c2859e768f1', '98f9c25a-d480-47a6-be41-6d05f2795e63', 'd319e243-8e30-4621-99ba-730a6e5896f3',
    'acabcb44-2e46-41bb-b73c-f327950deb44', '400f967a-518d-4472-b43e-b5386a5e3e67', 'a8aa2a3d-89c2-487c-be32-71539519ff2e',
    'b557c1de-95ee-4ff4-9992-dca9e5e939ce'];

function responde(int $code, array $out): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($out);
}

function s($v): string { return is_scalar($v) ? trim((string)$v) : ''; }

/* ── CORS: só o próprio domínio ── */
$origin = $TESTE ? '' : (string)($_SERVER['HTTP_ORIGIN'] ?? '');
$hostOrigin = $origin ? (string)(parse_url($origin, PHP_URL_HOST) ?: '') : '';
$origemOk = $hostOrigin === '' || $hostOrigin === 'premiumprocontractors.com' || substr($hostOrigin, -26) === '.premiumprocontractors.com';
if ($origin && $origemOk) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}
$metodo = $TESTE ? 'POST' : (string)($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($metodo === 'OPTIONS') { http_response_code(204); return; }
if ($metodo !== 'POST') { responde(405, ['ok' => false]); return; }
if (!$origemOk) { responde(403, ['ok' => false]); return; }

$raw = $TESTE ? (string)getenv('PP_RESERVA_BODY') : (string)file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if ($raw === '' || strlen($raw) > MAX_BODY) { responde(400, ['ok' => false]); return; }
$b = json_decode($raw, true);
if (!is_array($b)) { responde(400, ['ok' => false]); return; }

/* ── pasta de registro: fora da pasta pública quando possível ── */
$docRoot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
$dirs = [];
if ($TESTE && getenv('PP_RESERVA_DIR')) $dirs[] = (string)getenv('PP_RESERVA_DIR');
if ($docRoot && !$TESTE) $dirs[] = dirname($docRoot) . '/premium-leads-reserva';
$dirs[] = __DIR__ . '/_dados';
$dir = '';
foreach ($dirs as $d) {
    if ((is_dir($d) || @mkdir($d, 0750, true)) && is_writable($d)) { $dir = $d; break; }
}
if ($dir === __DIR__ . '/_dados' && !is_file($dir . '/.htaccess')) {
    @file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n");
}

/* ── limite por IP ── */
$ip = s($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '') ?: s($_SERVER['REMOTE_ADDR'] ?? '');
$ip = trim(explode(',', $ip)[0]);
$agora = time();
if ($dir) {
    $rf = $dir . '/rate-' . substr(hash('sha256', $ip . 'premium'), 0, 16) . '.json';
    $hist = is_file($rf) ? (json_decode((string)@file_get_contents($rf), true) ?: []) : [];
    $hist = array_values(array_filter($hist, fn($t) => is_int($t) && $t > $agora - RATE_JANELA));
    if (count($hist) >= RATE_MAX) { responde(429, ['ok' => false]); return; }
    $hist[] = $agora;
    @file_put_contents($rf, json_encode($hist), LOCK_EX);
}

/* ── dados do lead ── */
$isCall = s($b['lead_type'] ?? '') === 'call';
$nome = s($b['name'] ?? '') ?: trim(s($b['first_name'] ?? '') . ' ' . s($b['last_name'] ?? ''));
$semNome = $nome === '' || preg_match('/^call lead/i', $nome);
$email = s($b['email'] ?? '');
if (!preg_match('/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/', $email)) $email = '';
$rawPhone = s($b['phone'] ?? '');
$dig = preg_replace('/\D/', '', $rawPhone);
$phone = '';
if (str_starts_with($rawPhone, '+') && strlen($dig) >= 10) $phone = '+' . $dig;
elseif (strlen($dig) === 10) $phone = '+1' . $dig;
elseif (strlen($dig) === 11 && $dig[0] === '1') $phone = '+' . $dig;
elseif ((strlen($dig) === 12 || strlen($dig) === 13) && str_starts_with($dig, '55')) $phone = '+' . $dig;
if ($email === '' && $phone === '') { responde(422, ['ok' => false, 'error' => 'empty']); return; }
if ($semNome && !$isCall) { responde(422, ['ok' => false, 'error' => 'empty']); return; }

/* robô: o main.js já barra antes de enviar; aqui é a segunda trava (campo-armadilha "website") */
if (s($b['website'] ?? '') !== '' || s($b['hp'] ?? '') !== '') { responde(200, ['ok' => true]); return; }

/* ── canal (mesmo mapa do n8n) ── */
$CANON = ['site' => 'site', 'seo' => 'seo', 'seo_service' => 'seo', 'blog/artigo' => 'seo', 'google-ads' => 'google-ads'];
$srcRaw = s($b['source'] ?? '') ?: 'site';
$src = $CANON[$srcRaw] ?? $srcRaw;
$CANAL = ['site' => 'site-premiumpro', 'seo' => 'seo-premiumpro', 'google-ads' => 'google-premiumpro', 'meta-ads' => 'meta-premiumpro'];

/* ── nota: o mesmo texto do n8n (todas as respostas do formulário), com o aviso de envio reserva no topo ── */
$rot = ['name' => 'Name', 'first_name' => 'First name', 'last_name' => 'Last name', 'phone' => 'Phone', 'email' => 'Email',
    'service' => 'Service', 'city' => 'City', 'address' => 'Address', 'budget' => 'Budget', 'timeline' => 'Timeline',
    'brief_description_of_your_situation' => 'Message', 'message' => 'Message', 'contact_preference' => 'Contact preference',
    'how_did_you_hear' => 'How did you hear about us', 'page_name' => 'Page', 'page_path' => 'Page path', 'source' => 'Source',
    'source_detail' => 'Source detail', 'lead_type' => 'Lead type', 'pipeline_stage' => 'Stage requested',
    'consent_transactional' => 'Consent SMS (transactional)', 'consent_marketing' => 'Consent SMS (marketing)',
    'FONTE' => 'Fonte', 'PLATAFORMA' => 'Plataforma'];
$attrib = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
$pula = array_merge($attrib, ['tags', 'g-recaptcha-response', 'recaptcha_token', 'recaptchaToken', 'token', 'website', 'hp',
    'mg_envio_id', 'mg_reserva', 'event_id', 'event_time', 'event_source_url', 'fbc', 'fbp', 'client_user_agent']);
$vazio = fn($v) => $v === null || is_array($v) || trim((string)$v) === '';
$linhas = ['Premium Pro ' . ($isCall ? 'CALLBACK request (phone lead)' : 'site lead') . ' (all form answers below)',
    'BACKUP PATH: the main form system (n8n) was offline (' . (s($b['mg_reserva_motivo'] ?? '') ?: '?') . '), lead saved by the website backup.'];
$usados = [];
foreach ($rot as $k => $r) {
    if (!array_key_exists($k, $b) || $vazio($b[$k]) || isset($usados[$r])) continue;
    if ($k === 'name' && preg_match('/^call lead/i', (string)$b[$k])) continue;
    $linhas[] = $r . ': ' . trim((string)$b[$k]); $usados[$r] = 1;
}
foreach ($b as $k => $v) {
    if (isset($rot[$k]) || in_array($k, $pula, true) || $vazio($v)) continue;
    $linhas[] = $k . ': ' . trim((string)$v);
}
$at = [];
foreach ($attrib as $k) if (array_key_exists($k, $b) && !$vazio($b[$k])) $at[] = $k . ': ' . trim((string)$b[$k]);
if ($at) { $linhas[] = '--- Google Ads / Attribution ---'; array_push($linhas, ...$at); }
$nota = implode("\n", $linhas);

/* ── registro (antes de tudo: é a garantia de que o lead não se perde) ── */
$envioId = preg_replace('/[^a-z0-9]/i', '', s($b['mg_envio_id'] ?? '')) ?: bin2hex(random_bytes(6));
$registro = function (array $extra) use ($dir, $b, $envioId, $src, $ip) {
    if (!$dir) return false;
    $linha = json_encode(array_merge(['quando' => date('c'), 'envio' => $envioId, 'canal' => $src,
        'ip' => substr(hash('sha256', $ip), 0, 12), 'lead' => $b], $extra), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    return (bool)@file_put_contents($dir . '/leads-' . date('Y-m') . '.jsonl', $linha . "\n", FILE_APPEND | LOCK_EX);
};
if ($dir && is_file($dir . '/envio-' . $envioId)) { responde(200, ['ok' => true, 'dup' => true]); return; }
if ($dir) @touch($dir . '/envio-' . $envioId);

function http_json(string $metodo, string $url, ?array $corpo, array $hdr, int $timeout): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => min(5, $timeout), CURLOPT_USERAGENT => 'PremiumProSiteReserva/1.0',
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json', 'Accept: application/json'], $hdr)]);
    if ($corpo !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($corpo));
    $resp = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$code, is_string($resp) ? (json_decode($resp, true) ?: []) : []];
}

/* ── 1) n8n de novo, pelo servidor (o n8n faz tudo, inclusive o Lead da Meta) ── */
$fwd = $b; $fwd['mg_reserva'] = 'servidor';
[$c8n] = http_json('POST', N8N_URL, $fwd, [], 6);
if ($c8n >= 200 && $c8n < 300) {
    $registro(['destino' => 'n8n (pelo servidor)']);
    responde(200, ['ok' => true, 'via' => 'n8n']);
    return;
}

/* ── 2) n8n fora: GHL direto, igual ao fluxo do n8n ── */
$cfg = [];
$cfgFiles = [];
if ($TESTE && getenv('PP_RESERVA_CFG')) $cfgFiles[] = (string)getenv('PP_RESERVA_CFG');
if ($docRoot && !$TESTE) $cfgFiles[] = dirname($docRoot) . '/premium-lead-config.php';
if (!$TESTE) $cfgFiles[] = __DIR__ . '/_privado/config.php';
foreach ($cfgFiles as $cf) { if (is_file($cf)) { $tmp = include $cf; if (is_array($tmp)) { $cfg = $tmp; break; } } }
$token = s($cfg['ghl_token'] ?? '');
$ghl = ['feito' => false];
$serv = s($b['service'] ?? '');
$budget = s($b['budget'] ?? '');
if ($token) {
    $H = ['Authorization: Bearer ' . $token, 'Version: 2021-07-28'];
    $cf = [];
    $put = function (string $k, $v) use (&$cf) { $v = s($v); if ($v !== '') $cf[] = ['key' => $k, 'field_value' => $v]; };
    $put('brief_description_of_your_situation', $b['brief_description_of_your_situation'] ?? ($b['message'] ?? ''));
    $put('service', $serv);
    $put('investment_range', $budget);
    foreach (['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gbraid', 'wbraid', 'fbclid'] as $k) $put($k, $b[$k] ?? '');
    $put('gclid_ads', $b['gclid'] ?? '');
    $up = ['source' => $src, 'locationId' => GHL_LOCATION, 'customFields' => $cf];   // sem tags: upsert com tags apagaria as antigas
    if (!$semNome) {
        $partes = preg_split('/\s+/', $nome);
        $up['firstName'] = s($b['first_name'] ?? '') ?: $partes[0];
        $ln = s($b['last_name'] ?? '') ?: implode(' ', array_slice($partes, 1));
        if ($ln !== '') $up['lastName'] = $ln;
        $up['name'] = $nome;
    }
    if (s($b['address'] ?? '') !== '') $up['address1'] = s($b['address']);
    if ($email) $up['email'] = $email;
    if ($phone) $up['phone'] = $phone;
    [$cu, $ju] = http_json('POST', GHL_API . '/contacts/upsert', $up, $H, 12);
    if ($cu === 429 || $cu >= 500) { sleep(2); [$cu, $ju] = http_json('POST', GHL_API . '/contacts/upsert', $up, $H, 12); }
    $contato = is_array($ju['contact'] ?? null) ? $ju['contact'] : [];
    $contatoId = s($contato['id'] ?? '');
    if ($contatoId) {
        [, $jb] = http_json('GET', GHL_API . '/opportunities/search?location_id=' . GHL_LOCATION . '&pipeline_id=' . GHL_PIPELINE
            . '&status=open&contact_id=' . rawurlencode($contatoId), null, $H, 10);
        $ops = is_array($jb['opportunities'] ?? null) ? $jb['opportunities'] : [];
        http_json('DELETE', GHL_API . '/contacts/' . $contatoId . '/tags', ['tags' => ['novo-envio-premiumpro', 'novo-callback-premiumpro']], $H, 10);
        $antes = is_array($contato['tags'] ?? null) ? $contato['tags'] : [];
        $t = [];
        if (!in_array('premium pro', $antes, true)) {
            $t[] = 'premium pro';
            if ($src === 'google-ads') $t[] = 'google-ads';
            if ($src === 'meta-ads') $t[] = 'meta-ads';
        } else {
            $t[] = $isCall ? 'novo-callback-premiumpro' : 'novo-envio-premiumpro';
        }
        if (isset($CANAL[$src])) $t[] = $CANAL[$src];
        if ($isCall) array_push($t, 'call', 'ligacao', 'callback');
        foreach ($ops as $o) if (in_array($o['pipelineStageId'] ?? '', ATEND, true)) { $t[] = 'em-atendimento-premiumpro'; break; }
        $t[] = TAG_RESERVA;
        [$ct] = http_json('POST', GHL_API . '/contacts/' . $contatoId . '/tags', ['tags' => $t], $H, 10);
        [$cn] = http_json('POST', GHL_API . '/contacts/' . $contatoId . '/notes', ['body' => $nota], $H, 10);
        $oppId = '';
        if (!$ops) {
            $quem = $semNome ? ($rawPhone ?: 'call') : $nome;
            [, $jo] = http_json('POST', GHL_API . '/opportunities/', ['pipelineId' => GHL_PIPELINE, 'locationId' => GHL_LOCATION,
                'pipelineStageId' => GHL_STAGE, 'status' => 'open',
                'name' => strtoupper($src) . ' - ' . $quem . ($serv !== '' ? ' · ' . $serv : '') . ($budget !== '' ? ' · ' . $budget : ''),
                'contactId' => $contatoId, 'source' => $src], $H, 12);
            $oppId = s($jo['opportunity']['id'] ?? '');
        }
        $ghl = ['feito' => true, 'contato' => $contatoId, 'card' => $oppId ?: 'ja-tinha-aberto', 'http' => $cu, 'tags_http' => $ct, 'nota_http' => $cn];
    } else {
        $ghl = ['feito' => false, 'http' => $cu];
    }
}

/* ── 3) e-mail pra equipe (n8n fora = sempre avisa) ── */
$quemAssunto = $semNome ? ($rawPhone ?: 'call') : $nome;
$assunto = 'New website lead (backup): ' . $quemAssunto;
$corpoEmail = "A new lead came in through the website backup path (the main form system was offline).\n"
    . ($ghl['feito'] ? "It was also created in the CRM (contact " . $ghl['contato'] . ").\n" : "It is NOT in the CRM yet: please add it manually.\n")
    . "\n" . $nota . "\n";
$enviou = false;
if (!$TESTE) {
    $headers = "From: Premium Pro Website <no-reply@premiumprocontractors.com>\r\n"
        . ($email ? "Reply-To: " . $email . "\r\n" : '')
        . "Content-Type: text/plain; charset=UTF-8\r\n";
    $enviou = @mail(implode(',', EMAILS), '=?UTF-8?B?' . base64_encode($assunto) . '?=', $corpoEmail, $headers, '-fno-reply@premiumprocontractors.com');
}
$gravou = $registro(['destino' => 'reserva', 'n8n_http' => $c8n, 'ghl' => $ghl, 'email' => $enviou]);

if (!$gravou && !$enviou && !$ghl['feito']) { responde(500, ['ok' => false]); return; }
responde(200, ['ok' => true, 'via' => 'reserva', 'crm' => $ghl['feito']]);
