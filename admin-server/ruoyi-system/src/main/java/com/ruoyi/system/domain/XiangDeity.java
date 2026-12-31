package com.ruoyi.system.domain;

import java.io.Serializable;
import java.util.Date;
import com.ruoyi.common.annotation.Excel;
import com.ruoyi.common.annotation.Excel.ColumnType;

/**
 * 上香角色（对应香云柱业务表 deities）
 * 管理小程序祈福角色的名称、称号、介绍、祝祷语、徽记、主题、标签、排序与上下架状态。
 */
public class XiangDeity implements Serializable
{
    private static final long serialVersionUID = 1L;

    /** 角色ID */
    @Excel(name = "角色编号", cellType = ColumnType.NUMERIC)
    private Long id;

    /** 英文标识（与小程序插画 /assets/roles/{slug}.jpg 对应） */
    @Excel(name = "英文标识")
    private String slug;

    /** 角色名称 */
    @Excel(name = "角色名称")
    private String name;

    /** 称号短语 */
    @Excel(name = "称号短语")
    private String title;

    /** 角色介绍 */
    @Excel(name = "角色介绍")
    private String description;

    /** 祝祷语 */
    @Excel(name = "祝祷语")
    private String blessing;

    /** 分类 */
    @Excel(name = "分类")
    private String category;

    /** 徽记单字 */
    @Excel(name = "徽记")
    private String emblem;

    /** 配色主题 */
    @Excel(name = "配色主题")
    private String theme;

    /** 标签（英文逗号分隔） */
    @Excel(name = "标签")
    private String tags;

    /** 展示排序（越小越靠前） */
    @Excel(name = "排序", cellType = ColumnType.NUMERIC)
    private Integer sortOrder;

    /** 状态：1上架 0下架 */
    @Excel(name = "状态", readConverterExp = "1=上架,0=下架")
    private Integer isActive;

    /** 创建时间 */
    @Excel(name = "创建时间", dateFormat = "yyyy-MM-dd HH:mm:ss")
    private Date createTime;

    /** 更新时间 */
    @Excel(name = "更新时间", dateFormat = "yyyy-MM-dd HH:mm:ss")
    private Date updateTime;

    public Long getId()
    {
        return id;
    }

    public void setId(Long id)
    {
        this.id = id;
    }

    public String getSlug()
    {
        return slug;
    }

    public void setSlug(String slug)
    {
        this.slug = slug;
    }

    public String getName()
    {
        return name;
    }

    public void setName(String name)
    {
        this.name = name;
    }

    public String getTitle()
    {
        return title;
    }

    public void setTitle(String title)
    {
        this.title = title;
    }

    public String getDescription()
    {
        return description;
    }

    public void setDescription(String description)
    {
        this.description = description;
    }

    public String getBlessing()
    {
        return blessing;
    }

    public void setBlessing(String blessing)
    {
        this.blessing = blessing;
    }

    public String getCategory()
    {
        return category;
    }

    public void setCategory(String category)
    {
        this.category = category;
    }

    public String getEmblem()
    {
        return emblem;
    }

    public void setEmblem(String emblem)
    {
        this.emblem = emblem;
    }

    public String getTheme()
    {
        return theme;
    }

    public void setTheme(String theme)
    {
        this.theme = theme;
    }

    public String getTags()
    {
        return tags;
    }

    public void setTags(String tags)
    {
        this.tags = tags;
    }

    public Integer getSortOrder()
    {
        return sortOrder;
    }

    public void setSortOrder(Integer sortOrder)
    {
        this.sortOrder = sortOrder;
    }

    public Integer getIsActive()
    {
        return isActive;
    }

    public void setIsActive(Integer isActive)
    {
        this.isActive = isActive;
    }

    public Date getCreateTime()
    {
        return createTime;
    }

    public void setCreateTime(Date createTime)
    {
        this.createTime = createTime;
    }

    public Date getUpdateTime()
    {
        return updateTime;
    }

    public void setUpdateTime(Date updateTime)
    {
        this.updateTime = updateTime;
    }

    @Override
    public String toString()
    {
        return "XiangDeity{id=" + id + ", slug='" + slug + "', name='" + name + "', isActive=" + isActive + "}";
    }
}
