package com.ruoyi.system.service;

import java.util.List;
import com.ruoyi.system.domain.XiangDeity;

/**
 * 上香角色管理 服务层
 */
public interface IXiangDeityService
{
    List<XiangDeity> selectXiangDeityList(XiangDeity deity);

    XiangDeity selectXiangDeityById(Long id);

    boolean checkSlugUnique(String slug, Long excludeId);

    int insertXiangDeity(XiangDeity deity);

    int updateXiangDeity(XiangDeity deity);

    int deleteXiangDeityByIds(Long[] ids);
}
