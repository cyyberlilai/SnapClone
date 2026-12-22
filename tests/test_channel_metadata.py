import unittest
from unittest.mock import MagicMock, patch

import main


class TestChannelMetadataSync(unittest.TestCase):
    def test_apply_clean_entry_fallbacks_removes_part_prefix_and_propagates_uploader(self):
        entry = {
            "id": "BV1SmT96sEg3",
            "title": "Part 1",
            "duration": None,
            "thumbnail": None,
            "uploader": None,
        }
        bili_meta = {
            "BV1SmT96sEg3": {
                "id": "BV1SmT96sEg3",
                "title": "杀戮尖塔 2 开发两年弃 Unity！这套架构拯救无数独立游戏制作人",
                "duration": 161,
                "thumbnail": "https://i0.hdslb.com/bfs/archive/test.jpg",
                "uploader": "RepinSky",
            }
        }
        main._apply_clean_entry_fallbacks(
            entry,
            entry_url="https://www.bilibili.com/video/BV1SmT96sEg3",
            part_meta={"index": 1, "title": "Part 1", "duration": 0},
            parent_title="合集·杀戮尖塔2",
            parent_uploader="RepinSky",
            parent_thumb="https://i0.hdslb.com/bfs/archive/parent.jpg",
            bili_meta_by_id=bili_meta,
            idx=1,
        )
        self.assertEqual(entry["title"], "杀戮尖塔 2 开发两年弃 Unity！这套架构拯救无数独立游戏制作人")
        self.assertFalse(entry["title"].startswith("P1 ·"))
        self.assertEqual(entry["duration"], 161)
        self.assertEqual(entry["uploader"], "RepinSky")
        self.assertEqual(entry["thumbnail"], "https://i0.hdslb.com/bfs/archive/test.jpg")

    def test_apply_clean_entry_fallbacks_uses_part_title_without_p_prefix(self):
        entry = {"id": "BV1xx", "title": None, "duration": 0}
        main._apply_clean_entry_fallbacks(
            entry,
            entry_url="https://www.bilibili.com/video/BV1xx?p=2",
            part_meta={"index": 2, "title": "事件队列源码分析", "duration": 205},
            parent_title="合集",
            parent_uploader="RepinSky",
            parent_thumb="https://i0.hdslb.com/bfs/archive/p.jpg",
            bili_meta_by_id={},
            idx=2,
        )
        self.assertEqual(entry["title"], "事件队列源码分析")
        self.assertEqual(entry["duration"], 205)
        self.assertEqual(entry["uploader"], "RepinSky")

    @patch("main.requests.get")
    def test_fetch_bilibili_space_list_parses_season_and_uploader(self, mock_get):
        season_resp = MagicMock(status_code=200)
        season_resp.json.return_value = {
            "data": {
                "meta": {"name": "合集·杀戮尖塔2", "cover": "http://i0.hdslb.com/cover.jpg"},
                "archives": [
                    {"bvid": "BV1SmT96sEg3", "title": "第1期视频真实标题", "duration": 161, "pic": "http://i0.hdslb.com/1.jpg"},
                    {"bvid": "BV183M86dE8m", "title": "第2期视频真实标题", "duration": 185, "pic": "//i1.hdslb.com/2.jpg"},
                ],
            }
        }
        card_resp = MagicMock(status_code=200)
        card_resp.json.return_value = {"data": {"card": {"name": "RepinSky"}}}
        mock_get.side_effect = [season_resp, card_resp]

        res = main._fetch_bilibili_space_list("https://space.bilibili.com/97178918/lists/8518692?type=season", 50)
        self.assertIsNotNone(res)
        self.assertEqual(res["uploader"], "RepinSky")
        self.assertEqual(len(res["entries"]), 2)
        self.assertEqual(res["entries"][0]["title"], "第1期视频真实标题")
        self.assertEqual(res["entries"][1]["thumbnail"], "https://i1.hdslb.com/2.jpg")
        self.assertEqual(res["entries"][0]["uploader"], "RepinSky")

    @patch("main._probe_entry_detail_item")
    def test_enrich_collection_entries_respects_limit_and_falls_back(self, mock_probe):
        def fake_probe(ec, eu):
            if ec["id"] == "fail":
                raise RuntimeError("boom")
            return {**ec, "url": eu, "filesize": 123456, "formats": [{"id": "best", "label": "Best Quality (MP4)", "size_bytes": 123456}]}

        mock_probe.side_effect = fake_probe
        pairs = [
            ({"id": "ok1", "title": "Title 1"}, "https://example.com/1"),
            ({"id": "fail", "title": "Fallback Title", "uploader": "UP"}, "https://example.com/2"),
            ({"id": "tail", "title": "Tail Title"}, "https://example.com/3"),
        ]
        out = main._enrich_collection_entries(pairs, enrich_limit=2)
        self.assertEqual(len(out), 3)
        self.assertEqual(out[0]["filesize"], 123456)
        self.assertEqual(out[1]["title"], "Fallback Title")
        self.assertEqual(out[2]["title"], "Tail Title")


if __name__ == "__main__":
    unittest.main()
