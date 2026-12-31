package com.ruoyi.system.service.impl;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import com.ruoyi.common.exception.ServiceException;
import com.ruoyi.system.domain.XiangDeity;
import com.ruoyi.system.mapper.XiangDeityMapper;
import com.ruoyi.system.service.IXiangDeityService;

/**
 * 上香角色管理 服务层实现
 */
@Service
public class XiangDeityServiceImpl implements IXiangDeityService
{
    private static final Pattern SLUG_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{1,29}$");
    private static final Set<String> THEMES = new HashSet<String>(
            Arrays.asList("amber", "jade", "lotus", "crimson", "ocean", "earth", "ink"));
    private static final Set<String> RESERVED_SLUGS = new HashSet<String>(
            Arrays.asList("add", "edit", "list", "remove", "export", "checkSlugUnique"));

    @Autowired
    private XiangDeityMapper deityMapper;

    @Override
    public List<XiangDeity> selectXiangDeityList(XiangDeity deity)
    {
        return deityMapper.selectXiangDeityList(deity);
    }

    @Override
    public XiangDeity selectXiangDeityById(Long id)
    {
        return deityMapper.selectXiangDeityById(id);
    }

    @Override
    public boolean checkSlugUnique(String slug, Long excludeId)
    {
        if (slug == null || slug.trim().isEmpty())
        {
            return false;
        }
        String normalized = slug.trim().toLowerCase();
        return deityMapper.countSlug(normalized, excludeId) == 0;
    }

    @Override
    public int insertXiangDeity(XiangDeity deity)
    {
        normalizeAndValidate(deity);
        if (!checkSlugUnique(deity.getSlug(), null))
        {
            throw new ServiceException("新增上香角色失败，英文标识「" + deity.getSlug() + "」已存在");
        }
        return deityMapper.insertXiangDeity(deity);
    }

    @Override
    public int updateXiangDeity(XiangDeity deity)
    {
        if (deity.getId() == null)
        {
            throw new ServiceException("角色编号不能为空");
        }
        XiangDeity existing = deityMapper.selectXiangDeityById(deity.getId());
        if (existing == null)
        {
            throw new ServiceException("上香角色不存在或已被删除");
        }
        normalizeAndValidate(deity);
        if (!checkSlugUnique(deity.getSlug(), deity.getId()))
        {
            throw new ServiceException("修改上香角色失败，英文标识「" + deity.getSlug() + "」已存在");
        }
        return deityMapper.updateXiangDeity(deity);
    }

    @Override
    public int deleteXiangDeityByIds(Long[] ids)
    {
        if (ids == null || ids.length == 0)
        {
            return 0;
        }
        for (Long id : ids)
        {
            XiangDeity deity = deityMapper.selectXiangDeityById(id);
            if (deity == null)
            {
                continue;
            }
            int offerings = deityMapper.countOfferingRefs(id);
            int fortunes = deityMapper.countFortuneRefs(id);
            if (offerings > 0 || fortunes > 0)
            {
                throw new ServiceException("上香角色「" + deity.getName() + "」已有 " + offerings + " 条上香记录、"
                        + fortunes + " 条抽签记录，不能删除；请将其状态改为「下架」");
            }
        }
        return deityMapper.deleteXiangDeityByIds(ids);
    }

    private void normalizeAndValidate(XiangDeity deity)
    {
        if (deity == null)
        {
            throw new ServiceException("请求参数不能为空");
        }
        deity.setSlug(clean(deity.getSlug()).toLowerCase());
        deity.setName(clean(deity.getName()));
        deity.setTitle(clean(deity.getTitle()));
        deity.setDescription(cleanMultiline(deity.getDescription()));
        deity.setBlessing(clean(deity.getBlessing()));
        deity.setCategory(clean(deity.getCategory()).isEmpty() ? "民俗信仰" : clean(deity.getCategory()));
        deity.setEmblem(clean(deity.getEmblem()));
        deity.setTheme(clean(deity.getTheme()).toLowerCase());
        deity.setTags(normalizeTags(deity.getTags()));
        if (deity.getSortOrder() == null)
        {
            deity.setSortOrder(100);
        }
        if (deity.getIsActive() == null)
        {
            deity.setIsActive(1);
        }
        if (deity.getIsActive() != 0 && deity.getIsActive() != 1)
        {
            throw new ServiceException("上架状态只能为 1（上架）或 0（下架）");
        }

        if (!SLUG_PATTERN.matcher(deity.getSlug()).matches() || RESERVED_SLUGS.contains(deity.getSlug()))
        {
            throw new ServiceException("英文标识需为 2–30 位小写字母、数字或连字符，以字母或数字开头，且不能使用保留字");
        }
        checkLength(deity.getName(), "角色名称", 1, 40);
        checkLength(deity.getTitle(), "称号短语", 1, 80);
        checkLength(deity.getDescription(), "角色介绍", 1, 300);
        checkLength(deity.getBlessing(), "祝祷语", 1, 120);
        checkLength(deity.getCategory(), "分类", 1, 30);
        checkLength(deity.getEmblem(), "徽记", 1, 4);
        if (!THEMES.contains(deity.getTheme()))
        {
            throw new ServiceException("配色主题不合法，可选值：" + String.join("、", new String[] { "amber", "jade", "lotus", "crimson", "ocean", "earth", "ink" }));
        }
        if (deity.getTags() != null && deity.getTags().length() > 120)
        {
            throw new ServiceException("标签总长度不能超过 120 个字符");
        }
        if (deity.getSortOrder() < 0 || deity.getSortOrder() > 9999)
        {
            throw new ServiceException("展示排序需在 0 至 9999 之间");
        }
    }

    private void checkLength(String value, String label, int min, int max)
    {
        int length = value == null ? 0 : value.codePointCount(0, value.length());
        if (length < min)
        {
            throw new ServiceException(label + "不能为空");
        }
        if (length > max)
        {
            throw new ServiceException(label + "不能超过 " + max + " 个字符");
        }
    }

    private String clean(String value)
    {
        return value == null ? "" : value.replaceAll("\\s+", " ").trim();
    }

    private String cleanMultiline(String value)
    {
        if (value == null)
        {
            return "";
        }
        return value.replace("\r\n", "\n").replace('\r', '\n').replaceAll("[ \\t]+\\n", "\n")
                .replaceAll("\\n{3,}", "\n\n").trim();
    }

    private String normalizeTags(String value)
    {
        if (value == null || value.trim().isEmpty())
        {
            return "";
        }
        String[] parts = value.replace('，', ',').replace('、', ',').split(",");
        StringBuilder builder = new StringBuilder();
        int count = 0;
        for (String part : parts)
        {
            String tag = clean(part);
            if (tag.isEmpty())
            {
                continue;
            }
            if (tag.codePointCount(0, tag.length()) > 10)
            {
                throw new ServiceException("单个标签不能超过 10 个字符");
            }
            count++;
            if (count > 6)
            {
                throw new ServiceException("标签最多设置 6 个");
            }
            if (builder.length() > 0)
            {
                builder.append(',');
            }
            builder.append(tag);
        }
        return builder.toString();
    }
}
