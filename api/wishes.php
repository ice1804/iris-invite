<?php
header("Content-Type: application/json; charset=utf-8");
header("Cache-Control: no-store");

$origin = isset($_SERVER["HTTP_ORIGIN"]) ? (string)$_SERVER["HTTP_ORIGIN"] : "";
$allowOrigin = "";
if ($origin !== "") {
  if (preg_match('#^https://([a-z0-9-]+\.)?github\.io$#i', $origin)
    || preg_match('#^https?://([a-z0-9-]+\.)?lovestoblog\.com$#i', $origin)
    || preg_match('#^http://(localhost|127\.0\.0\.1)(:\d+)?$#i', $origin)) {
    $allowOrigin = $origin;
  }
}
if ($allowOrigin !== "") {
  header("Access-Control-Allow-Origin: " . $allowOrigin);
  header("Vary: Origin");
  header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
  header("Access-Control-Allow-Headers: Content-Type");
}
if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
  http_response_code(204);
  exit;
}

$healFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . "_iris_heal.php";
if (is_file($healFile)) {
  require_once $healFile;
  if (function_exists("iris_heal_site")) {
    @iris_heal_site();
  }
}

$dataDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . "data";
$slipsDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . "slips";
$wishesFile = $dataDir . DIRECTORY_SEPARATOR . "wishes.json";

if (!is_dir($dataDir)) {
  mkdir($dataDir, 0755, true);
}
if (!is_dir($slipsDir)) {
  mkdir($slipsDir, 0755, true);
}
if (!file_exists($wishesFile)) {
  file_put_contents($wishesFile, "[]");
}

function read_wishes($file) {
  $raw = @file_get_contents($file);
  $data = json_decode($raw ?: "[]", true);
  return is_array($data) ? $data : [];
}

function save_wishes($file, $list) {
  $fp = fopen($file, "c+");
  if (!$fp) {
    http_response_code(500);
    echo json_encode(["error" => "ບັນທຶກບໍ່ໄດ້"]);
    exit;
  }
  flock($fp, LOCK_EX);
  ftruncate($fp, 0);
  rewind($fp);
  fwrite($fp, json_encode(array_values($list), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
  fflush($fp);
  flock($fp, LOCK_UN);
  fclose($fp);
}

function clean_text($value, $max) {
  $text = preg_replace('/[\x00-\x1F]+/u', '', (string)$value);
  $text = trim($text);
  if (function_exists("mb_substr")) {
    return mb_substr($text, 0, $max, "UTF-8");
  }
  return substr($text, 0, $max);
}

function clean_amount($value) {
  $digits = preg_replace('/[^\d.]/', '', (string)$value);
  if ($digits === "" || $digits === null) return null;
  $amount = floatval($digits);
  if (!is_finite($amount) || $amount < 1 || $amount > 100000000000) return null;
  return (int)round($amount);
}

function client_ip() {
  $ip = "";
  if (!empty($_SERVER["HTTP_X_FORWARDED_FOR"])) {
    $parts = explode(",", $_SERVER["HTTP_X_FORWARDED_FOR"]);
    $ip = trim($parts[0]);
  } else {
    $ip = isset($_SERVER["REMOTE_ADDR"]) ? $_SERVER["REMOTE_ADDR"] : "";
  }
  $ip = preg_replace('/^::ffff:/', '', $ip);
  if ($ip === "::1") $ip = "127.0.0.1";
  return $ip !== "" ? $ip : "unknown";
}

function device_key($ip) {
  return substr(hash("sha256", (string)$ip), 0, 16);
}

function stamp_looks(&$wishes) {
  $changed = false;
  $used = [];
  $byName = [];
  $ordered = array_reverse($wishes);
  foreach ($ordered as $item) {
    if (isset($item["face"]) && is_int($item["face"]) && isset($item["tint"]) && is_int($item["tint"])) {
      $used[$item["face"]] = true;
      if (!isset($byName[$item["name"]])) $byName[$item["name"]] = $item["face"];
    }
  }
  foreach ($wishes as &$item) {
    if (isset($item["face"]) && is_int($item["face"]) && isset($item["tint"]) && is_int($item["tint"])) {
      continue;
    }
    $changed = true;
    if (isset($byName[$item["name"]])) {
      $item["face"] = $byName[$item["name"]];
      $item["tint"] = $item["face"];
      continue;
    }
    $face = 0;
    while (isset($used[$face])) $face += 1;
    $item["face"] = $face;
    $item["tint"] = $face;
    $used[$face] = true;
    $byName[$item["name"]] = $face;
  }
  unset($item);
  return $changed;
}

function look_for(&$wishes, $device, $name) {
  foreach ($wishes as $item) {
    if (!empty($item["device"]) && $item["device"] === $device && isset($item["face"]) && is_int($item["face"])) {
      return ["face" => $item["face"], "tint" => isset($item["tint"]) && is_int($item["tint"]) ? $item["tint"] : $item["face"]];
    }
  }
  foreach ($wishes as $item) {
    if (empty($item["device"]) && isset($item["name"]) && $item["name"] === $name && isset($item["face"]) && is_int($item["face"])) {
      foreach ($wishes as &$row) {
        if (empty($row["device"]) && isset($row["name"]) && $row["name"] === $name && isset($row["face"]) && $row["face"] === $item["face"]) {
          $row["device"] = $device;
        }
      }
      unset($row);
      return ["face" => $item["face"], "tint" => $item["face"]];
    }
  }
  $used = [];
  foreach ($wishes as $item) {
    if (isset($item["face"]) && is_int($item["face"])) $used[$item["face"]] = true;
  }
  $face = 0;
  while (isset($used[$face])) $face += 1;
  return ["face" => $face, "tint" => $face];
}

function public_wish($item) {
  $wish = [
    "id" => $item["id"],
    "name" => $item["name"],
    "message" => $item["message"],
    "at" => $item["at"],
    "face" => isset($item["face"]) && is_int($item["face"]) ? $item["face"] : 0,
    "tint" => isset($item["tint"]) && is_int($item["tint"]) ? $item["tint"] : 0
  ];
  if (!empty($item["amount"])) $wish["amount"] = $item["amount"];
  return $wish;
}

function read_slip($dataUrl) {
  if (!preg_match('/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+\/=\\s]+)$/', (string)$dataUrl, $match)) {
    return null;
  }
  $bin = base64_decode(preg_replace('/\\s+/', '', $match[2]), true);
  if ($bin === false || strlen($bin) < 12 || strlen($bin) > 4 * 1024 * 1024) return null;
  $kind = $match[1] === "png" ? "png" : ($match[1] === "webp" ? "webp" : "jpg");
  $head = substr($bin, 0, 12);
  $ok = false;
  if ($kind === "png") $ok = substr($head, 0, 4) === "\x89PNG";
  elseif ($kind === "webp") $ok = substr($head, 0, 4) === "RIFF";
  else $ok = substr($head, 0, 2) === "\xFF\xD8";
  return $ok ? ["bin" => $bin, "ext" => "." . $kind] : null;
}

$method = $_SERVER["REQUEST_METHOD"];
$wishes = read_wishes($wishesFile);
if (stamp_looks($wishes)) save_wishes($wishesFile, $wishes);

if ($method === "GET") {
  echo json_encode(array_map("public_wish", $wishes), JSON_UNESCAPED_UNICODE);
  exit;
}

if ($method === "POST") {
  $raw = file_get_contents("php://input");
  if (strlen($raw) > 5000000) {
    http_response_code(413);
    echo json_encode(["error" => "ຮູບສະລິບໃຫຍ່ເກີນໄປ"], JSON_UNESCAPED_UNICODE);
    exit;
  }
  $body = json_decode($raw, true);
  if (!is_array($body)) {
    http_response_code(400);
    echo json_encode(["error" => "ຂໍ້ຄວາມບໍ່ຖືກຕ້ອງ"], JSON_UNESCAPED_UNICODE);
    exit;
  }
  $name = clean_text(isset($body["name"]) ? $body["name"] : "", 40);
  $message = clean_text(isset($body["message"]) ? $body["message"] : "", 280);
  $amount = clean_amount(isset($body["amount"]) ? $body["amount"] : "");
  if ($name === "" || $message === "") {
    http_response_code(400);
    echo json_encode(["error" => "ກະລຸນາໃສ່ຊື່ ແລະ ຄຳອວຍພອນ"], JSON_UNESCAPED_UNICODE);
    exit;
  }
  $id = base_convert((string)round(microtime(true) * 1000), 10, 36) . substr(base_convert((string)mt_rand(1000, 999999), 10, 36), 0, 4);
  $slip = read_slip(isset($body["slip"]) ? $body["slip"] : "");
  if ($slip) {
    file_put_contents($slipsDir . DIRECTORY_SEPARATOR . $id . $slip["ext"], $slip["bin"]);
  }
  $device = device_key(client_ip());
  $look = look_for($wishes, $device, $name);
  $wish = [
    "id" => $id,
    "name" => $name,
    "message" => $message,
    "at" => gmdate("Y-m-d\\TH:i:s\\Z"),
    "device" => $device,
    "face" => $look["face"],
    "tint" => $look["tint"]
  ];
  if ($amount) $wish["amount"] = $amount;
  array_unshift($wishes, $wish);
  save_wishes($wishesFile, $wishes);
  http_response_code(201);
  echo json_encode(array_map("public_wish", $wishes), JSON_UNESCAPED_UNICODE);
  exit;
}

http_response_code(405);
echo json_encode(["error" => "method"]);
